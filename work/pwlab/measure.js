(() => {
  const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: Math.round(b.top), bottom: Math.round(b.bottom), h: Math.round(b.height) }; };
  const card = document.querySelector('.create-left .card').getBoundingClientRect();
  const msg = document.querySelector('#pw-msg').getBoundingClientRect();
  return JSON.stringify({
    card: r('.create-left .card'), msg: r('#pw-msg'), res: r('#res'), meter: r('#res-meter'), checks: r('#res-checks'),
    gapCardMsg: Math.round(msg.top - card.bottom),
    msgText: document.querySelector('#pw-msg').textContent,
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth
  });
})()
