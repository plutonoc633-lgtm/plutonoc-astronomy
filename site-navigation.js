(() => {
  'use strict';
  const motion=matchMedia('(prefers-reduced-motion:reduce)'),curtain=document.querySelector('[data-page-curtain]');
  if(!curtain)return;
  let epoch=0,timers=[],pendingCommit=null;
  const later=(fn,ms,token)=>{timers.push(setTimeout(()=>{if(token===epoch)fn();},ms));};
  const cancel=()=>{epoch++;timers.forEach(clearTimeout);timers=[];pendingCommit=null;document.documentElement.classList.remove('page-arriving');document.body.classList.remove('is-transitioning','is-transition-exiting');};
  function copy(title){curtain.querySelector('[data-curtain-kicker]').textContent='';curtain.querySelector('[data-curtain-category]').textContent=title;curtain.querySelector('[data-curtain-count]').textContent='';}
  function transition(title,commit,destination=null){
    const leavePosition={x:scrollX,y:scrollY};
    window.dispatchEvent(new Event('plutonoc:navigation-start'));
    const token=epoch;copy(title);
    document.querySelectorAll('.site-index.is-open').forEach(e=>{e.classList.remove('is-open');e.setAttribute('aria-hidden','true');});document.body.classList.remove('index-open');
    if(motion.matches){commit();return;}
    pendingCommit=commit;
    document.body.classList.add('is-transitioning');
    later(()=>{
      if(destination){try{sessionStorage.setItem('plutonoc.navigation.v1',JSON.stringify({title,destination,at:Date.now()}));history.replaceState({...history.state,pageScroll:leavePosition},'');}catch{}}
      pendingCommit=null;commit();
    },220,token);
    if(!destination){later(()=>{document.body.classList.remove('is-transitioning');document.body.classList.add('is-transition-exiting');},320,token);later(cancel,540,token);}
  }
  window.PlutonoCPageTransition=(title,commit)=>transition(title,commit);
  const incoming=window.plutonoCPageArrival;
  if(incoming){copy(incoming.title);const token=epoch;later(()=>{document.body.classList.add('is-transition-exiting');document.documentElement.classList.remove('page-arriving');},100,token);later(cancel,320,token);}
  else document.documentElement.classList.remove('page-arriving');
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const a=event.target.closest('a[href]');if(!a||a.hasAttribute('download')||a.target==='_blank'||a.classList.contains('pdf-hotspot'))return;
    const target=new URL(a.href,location.href);if(target.origin!==location.origin)return;
    const destination=target.pathname, current=location.pathname;
    if(destination===current&&target.search===location.search)return;
    if(destination!=='/'&&!/^\/(articles|read)\/(?:[a-z0-9-]+\/)?$/.test(destination))return;
    event.preventDefault();const category=a.dataset.galleryTarget;
    if(category)target.searchParams.set('category',category);
    const title=a.querySelector('b,h3')?.textContent||a.querySelector('img')?.alt||a.textContent.trim();
    const label=destination==='/read/astro-guide/'?'一张天文图像的诞生':destination==='/articles/'?'文章':destination==='/articles/astro-guide/'?'一张天文图像的诞生':title;
    transition(label,()=>location.assign(target.href),target.href);
  });
  motion.addEventListener('change',()=>{if(motion.matches){const commit=pendingCommit;cancel();commit?.();}});
  window.addEventListener('plutonoc:navigation-start',cancel);
  window.addEventListener('popstate',cancel);
  window.addEventListener('hashchange',cancel);
  window.addEventListener('pagehide',cancel);window.addEventListener('pageshow',event=>{
    if(event.persisted)cancel();
    if(event.persisted||performance.getEntriesByType('navigation')[0]?.type==='back_forward'){
      const position=history.state?.pageScroll;
      if(position)requestAnimationFrame(()=>scrollTo(position.x,position.y));
    }
  });
})();
