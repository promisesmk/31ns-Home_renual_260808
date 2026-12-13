/* 서비스 페이지: 위쪽 메뉴(#readiness · #certification)를 스크롤 위치에 맞춰 강조 */
(()=>{
  const links=[...document.querySelectorAll('.desktop-nav a[href^="#"], .mobile-menu-link[href^="#"]')];
  if(!links.length) return;
  const ids=[...new Set(links.map(a=>a.getAttribute('href').slice(1)))];
  const secs=ids.map(id=>document.getElementById(id)).filter(Boolean);
  if(!secs.length) return;
  let current='';
  const update=()=>{
    const line=innerHeight*0.4; let id=secs[0].id;
    for(const s of secs){ if(s.getBoundingClientRect().top<=line) id=s.id; }
    if(id===current) return; current=id;
    links.forEach(a=>{ if(a.getAttribute('href')==='#'+id) a.setAttribute('aria-current','location'); else a.removeAttribute('aria-current'); });
  };
  addEventListener('scroll',update,{passive:true}); addEventListener('resize',update); update();
})();
