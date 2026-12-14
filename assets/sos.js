/* ═══════════════════════════════════════════════
   日程の強さ（相手の勝率）。ESPN の日程と順位だけで計算する（手動のデータは使わない）
   ・勝率（summary）は、終わった試合もこれからの試合も相手の今の成績（standings）で集計する
     （Played と Remaining を同じ基準で比べられるように）
   ・games() の pre は、試合ごとの表示用の「対戦当時の成績」。ESPN の日程の competitors[].record は
     その試合の後の成績なので、その試合の勝ち負けを1つ引いて試合前に戻す
   ・相手の成績からは、このチームとの対戦分を除く（弱いチームほど、相手の成績に自分への勝ちが入って高く出るため）
   ・平均は、試合ごとの勝率の平均ではなく、相手の勝ち・負けを全部足してから勝率にする
     （同じ相手と何度対戦したら、その回数ぶん数える）。相手が 0-0 の試合は除く

   NBA.sos.games(schedule, teamId) → [{ eventId, oppId, done, pre: { w, l } | null }]
   NBA.sos.records(standings)      → { teamId: { w, l } }（今の成績）
   NBA.sos.summary(games, cur)     → { played: { w, l, n, pct }, left: { w, l, n, pct } }
   ═══════════════════════════════════════════════ */
(function () {
    window.NBA = window.NBA || {};
    const wl = s => { const m = /^(\d+)-(\d+)$/.exec(String(s || '').trim()); return m ? { w: +m[1], l: +m[2] } : null; };
    const total = c => wl((c?.record || c?.records || []).find(r => r.type === 'total')?.displayValue
        ?? (c?.record || c?.records || [])[0]?.displayValue);

    function games(sched, teamId) {
        const id = String(teamId);
        const h2h = {};   // 相手 → このチームとの対戦での相手の勝ち・負け（ここまで）
        const evs = (sched?.events || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date));
        const out = evs.flatMap(ev => {
            const comp = ev.competitions?.[0];
            const cs = comp?.competitors || [];
            const me = cs.find(c => String(c.team?.id) === id), opp = cs.find(c => String(c.team?.id) !== id);
            if (!me || !opp || +opp.team.id > 30) return [];
            const done = !!comp.status?.type?.completed;
            let pre = null;
            if (done) {
                const after = total(opp);
                const os = opp.score?.value ?? parseFloat(opp.score?.displayValue ?? opp.score);
                const ms = me.score?.value ?? parseFloat(me.score?.displayValue ?? me.score);
                const oppWon = opp.winner != null ? !!opp.winner : os > ms;
                const hh = h2h[opp.team.id] || { w: 0, l: 0 };
                // 試合前に戻し、さらにこのチームとのそれまでの対戦分を除く
                if (after) pre = oppWon ? { w: after.w - 1 - hh.w, l: after.l - hh.l } : { w: after.w - hh.w, l: after.l - 1 - hh.l };
                if (pre && (pre.w < 0 || pre.l < 0)) pre = null;
                h2h[opp.team.id] = oppWon ? { w: hh.w + 1, l: hh.l } : { w: hh.w, l: hh.l + 1 };
            }
            return [{ eventId: String(ev.id), oppId: String(opp.team.id), done, pre }];
        });
        out.h2h = h2h;
        return out;
    }

    function records(standings) {
        const m = {};
        (standings?.children || []).forEach(conf => (conf.standings?.entries || []).forEach(e => {
            const st = n => e.stats?.find(s => s.name === n)?.value;
            if (st('wins') != null) m[String(e.team.id)] = { w: st('wins'), l: st('losses') };
        }));
        return m;
    }

    function summary(gs, cur) {
        const add = (acc, r) => { if (r && r.w + r.l > 0) { acc.w += r.w; acc.l += r.l; acc.n++; } return acc; };
        // 今の成績から、このチームとの対戦分（終わった試合すべて）を除く
        const curEx = oppId => { const r = cur?.[oppId], hh = gs.h2h?.[oppId]; return r && hh ? { w: r.w - hh.w, l: r.l - hh.l } : r; };
        const played = gs.filter(g => g.done).reduce((a, g) => add(a, curEx(g.oppId)), { w: 0, l: 0, n: 0 });
        const left = gs.filter(g => !g.done).reduce((a, g) => add(a, curEx(g.oppId)), { w: 0, l: 0, n: 0 });
        [played, left].forEach(x => { x.pct = x.w + x.l ? x.w / (x.w + x.l) : null; });
        return { played, left };
    }

    // .523 の形
    const fmt = p => p == null ? '-' : p.toFixed(3).replace(/^0/, '');
    window.NBA.sos = { games, records, summary, fmt, wl };
})();
