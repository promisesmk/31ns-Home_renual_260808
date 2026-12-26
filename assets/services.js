/* 서비스 페이지: 위쪽 메뉴(#readiness · #certification)를 스크롤 위치에 맞춰 강조 */
(()=>{
  const links=[...document.querySelectorAll('.desktop-nav a[href^="#"], .mobile-menu-link[href^="#"], .svc-toc-bar a')];
  if(!links.length) return;
  const ids=[...new Set(links.map(a=>a.getAttribute('href').slice(1)))];
  const secs=ids.map(id=>document.getElementById(id)).filter(Boolean).sort((x,y)=>x.compareDocumentPosition(y)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1); /* 페이지 순서대로 */
  if(!secs.length) return;
  let current='';
  const update=()=>{
    const line=innerHeight*0.4; let id=secs[0].id;
    for(const s of secs){ if(s.getBoundingClientRect().top<=line) id=s.id; }
    if(id===current) return; current=id;
    links.forEach(a=>{ if(a.getAttribute('href')==='#'+id) a.setAttribute('aria-current','location'); else a.removeAttribute('aria-current'); });
    /* 위쪽 메뉴(시제품 진단 / 인증 대응)는 큰 구간으로 강조 */
    const part=document.getElementById('certification'); const inCert=part && part.getBoundingClientRect().top<=line;
    document.querySelectorAll('.desktop-nav a[href^="#"], .mobile-menu-link[href^="#"]').forEach(a=>{ if(a.getAttribute('href')===(inCert?'#certification':'#readiness')) a.setAttribute('aria-current','location'); else a.removeAttribute('aria-current'); });
    const cur=document.querySelector('.svc-toc-bar a[aria-current]'); if(cur&&cur.scrollIntoView){ const bar=cur.parentElement; bar.scrollLeft=cur.offsetLeft-bar.clientWidth/2+cur.clientWidth/2; }
  };
  addEventListener('scroll',update,{passive:true}); addEventListener('resize',update); update();
})();
