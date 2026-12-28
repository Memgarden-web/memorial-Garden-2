import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

export default async (req) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const siteAdminSecret = (process.env.SITE_ADMIN_PASSCODE || 'SOLACE-ADMIN-2026').trim();
  if (!supabaseUrl || !supabaseKey) return Response.json({ error: 'Missing Supabase env vars.' }, { status: 500 });

  const supabase = createClient(supabaseUrl, supabaseKey);
  const url = new URL(req.url);
  const memorialId = (url.searchParams.get('memorial') || '').trim();
  const actionParam = (url.searchParams.get('action') || '').trim();
  const providedPass = (req.headers.get('x-subadmin-pass') || '').trim();
  const mainSiteUrl = (process.env.MAIN_SITE_URL || 'https://sweetsolace-memorial-garden-1.netlify.app').replace(/\/$/, '');
  const isSiteAdmin = !!providedPass && providedPass === siteAdminSecret;

  if (!memorialId) return Response.json({ error: 'Missing memorial id' }, { status: 400 });

  let { data: plot } = await supabase.from('garden_plots').select('*').eq('memorial_id', memorialId).maybeSingle();
  if (!plot) {
    const upstream = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}`);
    if (!upstream.ok) return Response.json({ error: 'Memorial not found.' }, { status: 404 });
    const data = await upstream.json();
    const m = data.m;
    if (!m) return Response.json({ error: 'Memorial unavailable.' }, { status: 404 });
    const autoPass = `MEM-${Math.floor(1000 + Math.random() * 9000)}`;
    const inviteCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const { data: created } = await supabase.from('garden_plots').insert({
      memorial_id: memorialId,
      sub_admin_pass: autoPass,
      invite_code: inviteCode,
      visibility: 'public',
      full_name: m.name,
      dates: `${m.b || ''} — ${m.d || ''}`,
      epitaph: '“Forever radiant in the hearts of all who knew their joy.”',
      portrait_url: m.pic || '',
      candle_count: Math.max(1, Number(data.stats?.c || 1)),
      status: 'active'
    }).select('*').single();
    plot = created;
  }

  if (actionParam === 'passcode') {
    const cookieHeader = req.headers.get('cookie') || '';
    const authRes = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}`, {
      headers: cookieHeader ? { cookie: cookieHeader } : {}
    });
    let isWallOwner = false;
    if (authRes.ok) {
      const authData = await authRes.json();
      isWallOwner = !!(authData.m?.mine || authData.m?.coEditor || authData.isOwner);
    }
    const isHostPass = isSiteAdmin || isWallOwner || (!!providedPass && providedPass === plot.sub_admin_pass);
    if (!isHostPass) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    return Response.json({ memorial_id: memorialId, gardenPasscode: plot.sub_admin_pass, inviteCode: plot.invite_code });
  }

  const isHost = isSiteAdmin || (!!providedPass && providedPass === plot.sub_admin_pass);
  const { sub_admin_pass, invite_code, ...safePlot } = plot;
  return Response.json({
    plot: safePlot,
    isSubAdmin: isHost,
    isSiteAdmin,
    claimPasscode: (isHost || url.searchParams.get('claim') === '1') ? sub_admin_pass : undefined
  });
};
