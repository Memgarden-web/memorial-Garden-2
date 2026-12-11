import { neon } from '@neondatabase/serverless';

const sql = neon(process.env.NETLIFY_DATABASE_URL);

export default async (req) => {
  const url = new URL(req.url);
  const memorialId = (url.searchParams.get('memorial') || '').trim();
  const subAdminPass = (req.headers.get('x-subadmin-pass') || '').trim();
  const mainSiteUrl = (process.env.MAIN_SITE_URL || 'https://netlify.app').replace(/\/$/, '');

  try {
    if (req.method === 'GET') {
      if (!memorialId) {
        const list = await sql`SELECT memorial_id, full_name, dates, candle_count FROM garden_plots WHERE visibility = 'public' ORDER BY created_at DESC LIMIT 40`;
        return Response.json({ plots: list });
      }

      let [plot] = await sql`SELECT * FROM garden_plots WHERE memorial_id = ${memorialId}`;

      // AUTO-PROVISION FROM SWEET SOLACE IF FIRST VISIT
      if (!plot) {
        const upstream = await fetch(`${mainSiteUrl}/api/memorials/${encodeURIComponent(memorialId)}`);
        if (!upstream.ok) {
          return Response.json({ error: 'Memorial not found or is private on Sweet Solace.' }, { status: 404 });
        }
        const data = await upstream.json();
        const m = data.m;
        if (!m) return Response.json({ error: 'Memorial data unavailable.' }, { status: 404 });

        const autoPass = `MEM-${Math.floor(1000 + Math.random() * 9000)}`;
        const dates = `${m.b} — ${m.d}`;
        const shortEpitaph = (m.story || 'Forever radiant in the hearts of all who knew their joy.').slice(0, 140);
        const initialCandles = Math.max(1, Number(data.stats?.c || 1));

        [plot] = await sql`
          INSERT INTO garden_plots (memorial_id, sub_admin_pass, full_name, dates, epitaph, portrait_url, candle_count)
          VALUES (${memorialId}, ${autoPass}, ${m.name}, ${dates}, ${'“' + shortEpitaph + '”'}, ${m.pic || ''}, ${initialCandles})
          RETURNING *
        `;

        // Import existing approved tributes from Sweet Solace
        const existingTributes = (data.stats?.t || []).filter(t => !t.pending);
        for (const t of existingTributes) {
          await sql`
            INSERT INTO garden_tributes (memorial_id, author, message, status)
            VALUES (${memorialId}, ${t.n || 'Friend'}, ${t.m}, 'approved')
          `;
        }
        if (!existingTributes.length) {
          await sql`
            INSERT INTO garden_tributes (memorial_id, author, message, status)
            VALUES (${memorialId}, 'Sweet Solace Garden', 'Welcome to this peaceful Garden plot. Light a candle or leave a tribute on the scroll.', 'approved')
          `;
        }
      }

      const isSubAdmin = !!subAdminPass && subAdminPass === plot.sub_admin_pass;
      const tributes = isSubAdmin
        ? await sql`SELECT * FROM garden_tributes WHERE memorial_id = ${memorialId} ORDER BY created_at ASC`
        : await sql`SELECT * FROM garden_tributes WHERE memorial_id = ${memorialId} AND status = 'approved' ORDER BY created_at ASC`;

      const { sub_admin_pass, ...safePlot } = plot;
      return Response.json({
        plot: safePlot,
        tributes,
        isSubAdmin,
        // Reveal auto-generated passcode only if query has ?claim=1 (for the creator)
        claimPasscode: url.searchParams.get('claim') === '1' ? sub_admin_pass : undefined
      });
    }

    if (req.method === 'POST') {
      if (!memorialId) return Response.json({ error: 'Memorial ID required' }, { status: 400 });
      const [plot] = await sql`SELECT * FROM garden_plots WHERE memorial_id = ${memorialId}`;
      if (!plot) return Response.json({ error: 'Plot not found' }, { status: 404 });

      const body = await req.json();
      const isSubAdmin = !!subAdminPass && subAdminPass === plot.sub_admin_pass;

      if (body.action === 'add_tribute') {
        const author = (body.author || 'A Loving Friend').slice(0, 80);
        const message = (body.message || '').trim().slice(0, 500);
        if (!message) return Response.json({ error: 'Message required' }, { status: 400 });
        const status = isSubAdmin ? 'approved' : 'pending';
        await sql`INSERT INTO garden_tributes (memorial_id, author, message, status) VALUES (${memorialId}, ${author}, ${message}, ${status})`;
        return Response.json({ ok: true, status });
      }

      if (body.action === 'light_candle') {
        const [updated] = await sql`
          UPDATE garden_plots SET candle_count = candle_count + 1 WHERE memorial_id = ${memorialId} RETURNING candle_count
        `;
        return Response.json({ ok: true, candle_count: updated.candle_count });
      }

      if (body.action === 'verify_subadmin') {
        if (!isSubAdmin) return Response.json({ error: 'Invalid Sub-Admin Passcode' }, { status: 401 });
        return Response.json({ ok: true });
      }

      if (!isSubAdmin) return Response.json({ error: 'Unauthorized' }, { status: 401 });

      if (body.action === 'update_headstone') {
        await sql`
          UPDATE garden_plots
          SET title = ${body.title}, full_name = ${body.full_name}, dates = ${body.dates}, epitaph = ${body.epitaph}
          WHERE memorial_id = ${memorialId}
        `;
        return Response.json({ ok: true });
      }

      if (body.action === 'update_portrait') {
        await sql`
          UPDATE garden_plots
          SET portrait_url = ${body.portrait_url ?? plot.portrait_url}, portrait_style = ${body.portrait_style ?? plot.portrait_style}
          WHERE memorial_id = ${memorialId}
        `;
        return Response.json({ ok: true });
      }

      if (body.action === 'moderate_tribute') {
        if (body.decision === 'approve') {
          await sql`UPDATE garden_tributes SET status = 'approved' WHERE id = ${body.id} AND memorial_id = ${memorialId}`;
        } else {
          await sql`DELETE FROM garden_tributes WHERE id = ${body.id} AND memorial_id = ${memorialId}`;
        }
        return Response.json({ ok: true });
      }
    }

    return Response.json({ error: 'Method not allowed' }, { status: 405 });
  } catch (err) {
    return Response.json({ error: err.message }, { status: 500 });
  }
};
