import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';

// Host Garden passcode — derived exactly like the Sweet Solace API does
// (netlify/lib/handler.mjs) so the code shown in the memorial's Dashboard
// is the code that unlocks Host controls here. Set the SAME
// GARDEN_PASSCODE_SECRET in both Netlify sites to make it private; with no
// env var both fall back to the built-in default and still match.
const GARDEN_PASSCODE_FALLBACK = 'sweet-solace-garden-host-2026';
const gardenMac = (memorialId, secret) => crypto.createHmac('sha256', secret)
  .update('garden-host:' + String(memorialId))
  .digest('hex')
  .toUpperCase();
// Full-length token used server-to-server with the Sweet Solace API. It only
// exists when the shared secret is configured, so a private memorial can never
// be read with a token derived from the public fallback.
const gardenTokenFor = (memorialId) => {
  const secret = (process.env.GARDEN_PASSCODE_SECRET || '').trim();
  return secret ? gardenMac(memorialId, secret) : '';
};
const gardenPasscodeFor = (memorialId) =>
  'MEM-' + (gardenTokenFor(memorialId) || gardenMac(memorialId, GARDEN_PASSCODE_FALLBACK)).slice(0, 4);

// CORS (read-only): the other Sweet Solace spaces (Pets Paradise / the Hall
// studio on the halls site) verify a visitor's MEM-XXXX Host passcode against
// this function as a fallback when their own copy is unreachable. Only the
// GET (read) path is exposed cross-origin; every POST action stays
// same-origin, so nothing can be mutated from another site.
const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-subadmin-pass, x-invite-code',
};

export default async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const siteAdminSecret = (process.env.SITE_ADMIN_PASSCODE || 'SOLACE-ADMIN-2026').trim();

  if (!supabaseUrl || !supabaseKey) {
    return Response.json(
      { error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Netlify Environment Variables.' },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const url = new URL(req.url);
  const memorialId = (url.searchParams.get('memorial') || '').trim();
  const providedPass = (req.headers.get('x-subadmin-pass') || url.searchParams.get('pass') || '').trim();
  const inviteCode = (req.headers.get('x-invite-code') || url.searchParams.get('invite') || '').trim();
  const mainSiteUrl = (process.env.MAIN_SITE_URL || 'https://sweetsolace-memorial-garden-1.netlify.app').replace(/\/$/, '');

  const isSiteAdmin = !!providedPass && providedPass === siteAdminSecret;

  try {
    const { data: settings } = await supabase
      .from('garden_settings')
      .select('bg_image_url')
      .eq('id', 1)
      .maybeSingle();

    if (req.method === 'GET') {
      if (!memorialId) {
        let dirQuery = supabase
          .from('garden_plots')
          .select('memorial_id, full_name, dates, candle_count, visibility')
          .order('created_at', { ascending: false })
          .limit(50);

        if (!isSiteAdmin) {
          dirQuery = dirQuery.eq('visibility', 'public').neq('status', 'paused');
        }

        const { data: list, error } = await dirQuery;
        if (error) throw error;
        return Response.json({
          plots: list || [],
          isSiteAdmin,
          globalBgUrl: settings?.bg_image_url || ''
        }, { headers: CORS_HEADERS });
      }

      let { data: plot } = await supabase
        .from('garden_plots')
        .select('*')
        .eq('memorial_id', memorialId)
        .maybeSingle();

      // AUTO-PROVISION FROM SWEET SOLACE ON FIRST VISIT
      if (!plot) {
        const upstream = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}?gardenToken=${gardenTokenFor(memorialId)}`);

        if (!upstream.ok) {
          if (upstream.status === 401 || upstream.status === 403) {
            return Response.json(
              { lockedPrivate: true, error: 'This memorial is private. An invitation link or Host Passcode is required.' },
              { status: 403, headers: CORS_HEADERS }
            );
          }
          return Response.json(
            { error: 'Memorial not found on Sweet Solace. Please open it from your Memorial Wall first.' },
            { status: 404, headers: CORS_HEADERS }
          );
        }

        const data = await upstream.json();
        const m = data.m;
        if (!m) {
          return Response.json({ error: 'Memorial data unavailable.' }, { status: 404 });
        }

        const isPrivateOnWall = !!(m.private || m.isPrivate || m.locked || m.visibility === 'private');
        const visibility = isPrivateOnWall ? 'private' : 'public';
        const autoPass = gardenPasscodeFor(memorialId);
        const generatedInvite = crypto.randomBytes(3).toString('hex').toUpperCase();
        const dates = `${m.b || ''} — ${m.d || ''}`.replace(/^ — | — $/g, '');
        const shortEpitaph = (m.story || 'Forever radiant in the hearts of all who knew their joy.').slice(0, 140);
        const portraitPic = m.pic || m.photo || m.image || m.avatar || '';
        const initialCandles = Math.max(1, Number(data.stats?.c || 1));

        const { data: createdPlot, error: insertErr } = await supabase
          .from('garden_plots')
          .insert({
            memorial_id: memorialId,
            sub_admin_pass: autoPass,
            visibility,
            invite_code: generatedInvite,
            full_name: m.name,
            dates,
            epitaph: '“' + shortEpitaph + '”',
            portrait_url: portraitPic,
            candle_count: initialCandles,
            status: 'active'
          })
          .select('*')
          .single();

        if (insertErr) throw insertErr;
        plot = createdPlot;

        const existingTributes = (data.stats?.t || []).filter(t => !t.pending);
        if (existingTributes.length) {
          await supabase.from('garden_tributes').insert(
            existingTributes.map(t => ({
              memorial_id: memorialId,
              author: t.n || 'Friend',
              message: t.m,
              status: 'approved'
            }))
          );
        } else {
          await supabase.from('garden_tributes').insert({
            memorial_id: memorialId,
            author: 'Sweet Solace Garden',
            message: 'Welcome to this peaceful Garden plot. Light a candle or leave a tribute on the scroll.',
            status: 'approved'
          });
        }
      }

      // Passcode lookup for the memorial owner (kept from the previous live function).
      if (url.searchParams.get('action') === 'passcode') {
        const cookie = req.headers.get('cookie') || '';
        const authRes = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}`, {
          headers: cookie ? { cookie } : {}
        });
        let isWallOwner = false;
        if (authRes.ok) {
          const authData = await authRes.json();
          isWallOwner = !!(authData.m?.mine || authData.m?.coEditor || authData.isOwner);
        }
        if (!(isSiteAdmin || isWallOwner || (!!providedPass && providedPass === plot.sub_admin_pass))) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return Response.json({ memorial_id: memorialId, gardenPasscode: plot.sub_admin_pass, inviteCode: plot.invite_code });
      }

      const derivedPass = gardenPasscodeFor(memorialId);
      const isHost = isSiteAdmin || (!!providedPass && (providedPass === plot.sub_admin_pass || providedPass === derivedPass));
      // Converge legacy plots (created with a random passcode) onto the
      // Sweet Solace-issued passcode once the owner presents it.
      if (isHost && !isSiteAdmin && plot && providedPass === derivedPass && plot.sub_admin_pass !== derivedPass) {
        await supabase.from('garden_plots').update({ sub_admin_pass: derivedPass }).eq('memorial_id', memorialId);
        plot.sub_admin_pass = derivedPass;
      }
      // Which plan is the memorial owner on? Decides access to the Extension Garden and Hall.
      if (url.searchParams.get('action') === 'access') {
        if (!isHost) return Response.json({ error: 'Host access required.' }, { status: 401 });
        if (isSiteAdmin) return Response.json({ plan: 'family' });
        let plan = null;
        try {
          const res = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}?gardenToken=${gardenTokenFor(memorialId)}`);
          if (res.ok) plan = (await res.json()).stats?.ownerPlan || null;
        } catch (e) {
          console.error('Plan check failed:', e.message);
        }
        return Response.json({ plan });
      }

      const hasGuestAccess =
        plot.visibility === 'public' ||
        isHost ||
        (!!plot.invite_code && inviteCode.toUpperCase() === plot.invite_code.toUpperCase());

      if (!hasGuestAccess) {
        return Response.json(
          {
            lockedPrivate: true,
            memorial_id: plot.memorial_id,
            full_name: plot.full_name,
            error: 'This Memorial Plot is private. Enter your Guest Invitation Code or Host Passcode to view.'
          },
          { status: 403 }
        );
      }

      if (plot.status === 'paused' && !isSiteAdmin) {
        return Response.json(
          { error: 'This Memorial Plot is currently paused by the Site Administrator.' },
          { status: 403 }
        );
      }

      let tribQuery = supabase
        .from('garden_tributes')
        .select('*')
        .eq('memorial_id', memorialId)
        .order('created_at', { ascending: true });

      if (!isHost) {
        tribQuery = tribQuery.eq('status', 'approved');
      }

      const { data: tributes, error: tribErr } = await tribQuery;
      if (tribErr) throw tribErr;

      const { data: catalog } = await supabase
        .from('garden_music_catalog')
        .select('id, title, category, mp3_url, is_premium')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      const { sub_admin_pass, invite_code, ...safePlot } = plot;
      return Response.json({
        build: 'tributes-fix-2',
        plot: safePlot,
        tributes: tributes || [],
        catalog: catalog || [],
        isSubAdmin: isHost,
        isSiteAdmin,
        globalBgUrl: settings?.bg_image_url || '',
        claimPasscode: isHost ? derivedPass : undefined,
        inviteCode: isHost ? invite_code : undefined
      }, { headers: CORS_HEADERS });
    }

    if (req.method === 'POST') {
      const body = await req.json();

      if (body.action === 'update_global_bg') {
        if (!isSiteAdmin) return Response.json({ error: 'Site Admin access required.' }, { status: 401 });
        const { error } = await supabase
          .from('garden_settings')
          .upsert({ id: 1, bg_image_url: body.globalBgUrl || body.bg_image_url || '' });
        if (error) throw error;
        return Response.json({ ok: true });
      }

      // --- SITE ADMIN MASTER PORTAL ACTIONS ---
      if (body.action === 'admin_overview') {
        if (!isSiteAdmin) return Response.json({ error: 'Site Admin access required.' }, { status: 401 });
        const { data: plots, error: pErr } = await supabase
          .from('garden_plots')
          .select('memorial_id, full_name, dates, visibility, status, sub_admin_pass, candle_count, created_at')
          .order('created_at', { ascending: false });
        if (pErr) throw pErr;

        const { data: tracks, error: tErr } = await supabase
          .from('garden_music_catalog')
          .select('*')
          .order('sort_order', { ascending: true });
        if (tErr) throw tErr;

        return Response.json({
          plots: plots || [],
          tracks: tracks || [],
          globalBgUrl: settings?.bg_image_url || ''
        });
      }

      if (body.action === 'admin_plot_status') {
        if (!isSiteAdmin) return Response.json({ error: 'Site Admin access required.' }, { status: 401 });
        const targetId = (body.targetMemorialId || '').trim();
        if (!targetId) return Response.json({ error: 'Target Memorial ID required.' }, { status: 400 });

        if (body.status === 'delete') {
          await supabase.from('garden_tributes').delete().eq('memorial_id', targetId);
          const { error } = await supabase.from('garden_plots').delete().eq('memorial_id', targetId);
          if (error) throw error;
        } else {
          const nextStatus = body.status === 'paused' ? 'paused' : 'active';
          const { error } = await supabase
            .from('garden_plots')
            .update({ status: nextStatus })
            .eq('memorial_id', targetId);
          if (error) throw error;
        }
        return Response.json({ ok: true });
      }

      if (body.action === 'admin_add_music') {
        if (!isSiteAdmin) return Response.json({ error: 'Site Admin access required.' }, { status: 401 });
        const title = (body.title || '').trim();
        const category = (body.category || 'Celebration').trim();
        let mp3Url = (body.mp3_url || '').trim();

        if (body.fileBase64 && body.fileName) {
          const cleanName = `${Date.now()}-${body.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
          const base64Data = body.fileBase64.split(',').pop();
          const buffer = Buffer.from(base64Data, 'base64');

          await supabase.storage.createBucket('garden-audio', { public: true }).catch(() => {});

          const { error: upErr } = await supabase.storage
            .from('garden-audio')
            .upload(cleanName, buffer, { contentType: 'audio/mpeg', upsert: true });
          if (upErr) throw upErr;
          if (upErr) throw upErr;

          const { data: pub } = supabase.storage.from('garden-audio').getPublicUrl(cleanName);
          mp3Url = pub.publicUrl;
        }

        if (!title || !mp3Url) {
          return Response.json({ error: 'Track title and either an MP3 file or URL are required.' }, { status: 400 });
        }

        const { error } = await supabase.from('garden_music_catalog').insert({
          title,
          category,
          mp3_url: mp3Url,
          is_premium: !!body.is_premium,
          is_active: true
        });
        if (error) throw error;
        return Response.json({ ok: true, mp3_url: mp3Url });
      }

      if (body.action === 'admin_delete_music') {
        if (!isSiteAdmin) return Response.json({ error: 'Site Admin access required.' }, { status: 401 });
        const { error } = await supabase.from('garden_music_catalog').delete().eq('id', body.trackId);
        if (error) throw error;
        return Response.json({ ok: true });
      }
      // --- END SITE ADMIN MASTER PORTAL ACTIONS ---

      if (!memorialId) return Response.json({ error: 'Memorial ID required' }, { status: 400 });

      const { data: plot } = await supabase
        .from('garden_plots')
        .select('*')
        .eq('memorial_id', memorialId)
        .maybeSingle();

      if (!plot) return Response.json({ error: 'Plot not found' }, { status: 404 });

      const derivedPass = gardenPasscodeFor(memorialId);
      const isHost = isSiteAdmin || (!!providedPass && (providedPass === plot.sub_admin_pass || providedPass === derivedPass));
      // Converge legacy plots (created with a random passcode) onto the
      // Sweet Solace-issued passcode once the owner presents it.
      if (isHost && !isSiteAdmin && plot && providedPass === derivedPass && plot.sub_admin_pass !== derivedPass) {
        await supabase.from('garden_plots').update({ sub_admin_pass: derivedPass }).eq('memorial_id', memorialId);
        plot.sub_admin_pass = derivedPass;
      }

      if (body.action === 'add_tribute') {
        const author = (body.visitor_name || body.author || 'A Loving Friend').slice(0, 80);
        const message = (body.message || '').trim().slice(0, 500);
        if (!message) return Response.json({ error: 'Message required' }, { status: 400 });

        const status = isHost ? 'approved' : 'pending';
        const { error } = await supabase.from('garden_tributes').insert({
          memorial_id: memorialId,
          author,
          message,
          status
        });
        if (error) throw error;
        return Response.json({ ok: true, status });
      }

      if (body.action === 'light_candle') {
        const nextCount = (plot.candle_count || 1) + 1;
        const { error } = await supabase
          .from('garden_plots')
          .update({ candle_count: nextCount })
          .eq('memorial_id', memorialId);

        if (error) throw error;
        return Response.json({ ok: true, candle_count: nextCount });
      }

      if (body.action === 'verify_subadmin') {
        if (!isHost) return Response.json({ error: 'Invalid Passcode' }, { status: 401 });
        return Response.json({ ok: true, isSiteAdmin });
      }

      if (!isHost) return Response.json({ error: 'Unauthorized' }, { status: 401 });

      if (body.action === 'update_privacy') {
        const vis = body.visibility === 'private' ? 'private' : 'public';
        const code = plot.invite_code || crypto.randomBytes(3).toString('hex').toUpperCase();
        const { error } = await supabase
          .from('garden_plots')
          .update({ visibility: vis, invite_code: code })
          .eq('memorial_id', memorialId);
        if (error) throw error;
        return Response.json({ ok: true, visibility: vis, inviteCode: code, invite_code: code });
      }

      if (body.action === 'update_plot' || body.action === 'update_headstone' || body.action === 'update_portrait') {
        const updates = {};
        if (body.title !== undefined) updates.title = body.title;
        if (body.full_name !== undefined) updates.full_name = body.full_name;
        if (body.dates !== undefined) updates.dates = body.dates;
        if (body.epitaph !== undefined) updates.epitaph = body.epitaph;
        if (body.portrait_url !== undefined) updates.portrait_url = body.portrait_url;
        if (body.portrait_style !== undefined) updates.portrait_style = body.portrait_style;

        const { error } = await supabase
          .from('garden_plots')
          .update(updates)
          .eq('memorial_id', memorialId);

        if (error) throw error;
        return Response.json({ ok: true });
      }

      if (body.action === 'update_music') {
        const trackId = (body.music_track_id || '').trim();
        if (trackId) {
          const { data: validTrack } = await supabase
            .from('garden_music_catalog')
            .select('id, is_premium')
            .eq('id', trackId)
            .eq('is_active', true)
            .maybeSingle();

          if (!validTrack) return Response.json({ error: 'Track not in approved catalog.' }, { status: 400 });
          if (validTrack.is_premium && !isSiteAdmin) {
            return Response.json({ error: 'Available in the Site Shop.' }, { status: 403 });
          }
        }

        const { error } = await supabase
          .from('garden_plots')
          .update({ music_track_id: trackId || null })
          .eq('memorial_id', memorialId);

        if (error) throw error;
        return Response.json({ ok: true });
      }

      if (body.action === 'approve_tribute' || body.action === 'delete_tribute' || body.action === 'moderate_tribute') {
        const targetId = body.tributeId || body.id;
        const isApprove = body.action === 'approve_tribute' || body.decision === 'approve';
        if (isApprove) {
          const { error } = await supabase
            .from('garden_tributes')
            .update({ status: 'approved' })
            .eq('id', targetId)
            .eq('memorial_id', memorialId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('garden_tributes')
            .delete()
            .eq('id', targetId)
            .eq('memorial_id', memorialId);
          if (error) throw error;
        }
        return Response.json({ ok: true });
      }
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
};


