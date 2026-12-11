import { createClient } from '@supabase/supabase-js';

export default async (req) => {
  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return Response.json(
      { error: 'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Netlify Environment Variables.' },
      { status: 500 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const url = new URL(req.url);
  const memorialId = (url.searchParams.get('memorial') || '').trim();
  const subAdminPass = (req.headers.get('x-subadmin-pass') || '').trim();
  const mainSiteUrl = (process.env.MAIN_SITE_URL || 'https://netlify.app').replace(/\/$/, '');

  try {
    if (req.method === 'GET') {
      if (!memorialId) {
        const { data: list, error } = await supabase
          .from('garden_plots')
          .select('memorial_id, full_name, dates, candle_count')
          .eq('visibility', 'public')
          .order('created_at', { ascending: false })
          .limit(40);

        if (error) throw error;
        return Response.json({ plots: list || [] });
      }

      let justCreated = false;
      let { data: plot } = await supabase
        .from('garden_plots')
        .select('*')
        .eq('memorial_id', memorialId)
        .maybeSingle();

      // AUTO-PROVISION FROM SWEET SOLACE ON FIRST VISIT
      if (!plot) {
        let m = null;
        let data = {};
        const upstream = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}`);

        if (upstream.ok) {
          data = await upstream.json();
          m = data.m;
        }

        if (!m) {
          const prettyName = memorialId
            .split('-')
            .map(w => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
          m = {
            name: prettyName,
            b: 1950,
            d: 2026,
            story: 'A beloved presence in the lives of everyone who knew them. Friends and family gather here to share stories and keep their memory shining.',
            pic: ''
          };
        }

        const autoPass = `MEM-${Math.floor(1000 + Math.random() * 9000)}`;
        const dates = `${m.b} — ${m.d}`;
        const shortEpitaph = (m.story || 'Forever radiant in the hearts of all who knew their joy.').slice(0, 140);
        const initialCandles = Math.max(1, Number(data.stats?.c || 1));

        const { data: createdPlot, error: insertErr } = await supabase
          .from('garden_plots')
          .insert({
            memorial_id: memorialId,
            sub_admin_pass: autoPass,
            full_name: m.name,
            dates,
            epitaph: '“' + shortEpitaph + '”',
            portrait_url: m.pic || '',
            candle_count: initialCandles
          })
          .select('*')
          .single();

        if (insertErr) throw insertErr;
        plot = createdPlot;
        justCreated = true;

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

      const isSubAdmin = !!subAdminPass && subAdminPass === plot.sub_admin_pass;
      let tribQuery = supabase
        .from('garden_tributes')
        .select('*')
        .eq('memorial_id', memorialId)
        .order('created_at', { ascending: true });

      if (!isSubAdmin) {
        tribQuery = tribQuery.eq('status', 'approved');
      }

      const { data: tributes, error: tribErr } = await tribQuery;
      if (tribErr) throw tribErr;

      const { data: catalog } = await supabase
        .from('garden_music_catalog')
        .select('id, title, category, mp3_url, is_premium')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });

      const { sub_admin_pass, ...safePlot } = plot;
      return Response.json({
        plot: safePlot,
        tributes: tributes || [],
        catalog: catalog || [],
        isSubAdmin,
        claimPasscode: (justCreated || url.searchParams.get('claim') === '1') ? sub_admin_pass : undefined
      });
    }

    if (req.method === 'POST') {
      if (!memorialId) return Response.json({ error: 'Memorial ID required' }, { status: 400 });

      const { data: plot } = await supabase
        .from('garden_plots')
        .select('*')
        .eq('memorial_id', memorialId)
        .maybeSingle();

      if (!plot) return Response.json({ error: 'Plot not found' }, { status: 404 });

      const body = await req.json();
      const isSubAdmin = !!subAdminPass && subAdminPass === plot.sub_admin_pass;

      if (body.action === 'add_tribute') {
        const author = (body.author || 'A Loving Friend').slice(0, 80);
        const message = (body.message || '').trim().slice(0, 500);
        if (!message) return Response.json({ error: 'Message required' }, { status: 400 });

        const status = isSubAdmin ? 'approved' : 'pending';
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
        if (!isSubAdmin) return Response.json({ error: 'Invalid Sub-Admin Passcode' }, { status: 401 });
        return Response.json({ ok: true });
      }

      if (!isSubAdmin) return Response.json({ error: 'Unauthorized' }, { status: 401 });

      if (body.action === 'update_headstone') {
        const { error } = await supabase
          .from('garden_plots')
          .update({
            title: body.title,
            full_name: body.full_name,
            dates: body.dates,
            epitaph: body.epitaph
          })
          .eq('memorial_id', memorialId);

        if (error) throw error;
        return Response.json({ ok: true });
      }

      if (body.action === 'update_portrait') {
        const { error } = await supabase
          .from('garden_plots')
          .update({
            portrait_url: body.portrait_url ?? plot.portrait_url,
            portrait_style: body.portrait_style ?? plot.portrait_style
          })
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

          if (!validTrack) {
            return Response.json({ error: 'Selected audio track is not in the approved catalog.' }, { status: 400 });
          }
          if (validTrack.is_premium) {
            return Response.json({ error: 'This ambient sound pack is available in the Site Shop.' }, { status: 403 });
          }
        }

        const { error } = await supabase
          .from('garden_plots')
          .update({ music_track_id: trackId })
          .eq('memorial_id', memorialId);

        if (error) throw error;
        return Response.json({ ok: true });
      }

      if (body.action === 'moderate_tribute') {
        if (body.decision === 'approve') {
          const { error } = await supabase
            .from('garden_tributes')
            .update({ status: 'approved' })
            .eq('id', body.id)
            .eq('memorial_id', memorialId);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('garden_tributes')
            .delete()
            .eq('id', body.id)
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
