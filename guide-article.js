(() => {
  'use strict';
  const groups = [{title:'认识天文摄影',start:3,end:9},{title:'拍摄准备',start:10,end:15},{title:'设备与拍摄',start:16,end:22},{title:'图像处理',start:23,end:31},{title:'作品与参考资料',start:32,end:39}];
  const host = document.querySelector('[data-guide-outline]');
  let saved = 1;
  try { saved = Number(localStorage.getItem('plutonoc.guide.astro-guide.page.v1')) || 1; } catch {}
  if (saved > 1 && saved <= 39) {
    document.querySelector('[data-continue-reading]').href = '/read/astro-guide/?page=' + saved;
    document.querySelector('[data-continue-reading]').firstChild.textContent = '继续阅读 ';
    document.querySelector('[data-reading-note]').textContent = '上次读到第 ' + saved + ' 页';
  }
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
  window.addEventListener('pagehide',()=>controller.abort(),{once:true});
  fetch('/assets/publications/astro-guide/guide.json',{signal:controller.signal}).then(r => {if(!r.ok)throw Error('目录加载失败');return r.json();}).then(data => {
    host.replaceChildren();
    for (const group of groups) {
      const section=document.createElement('section');section.className='chapter-group';
      const heading=document.createElement('h3');heading.textContent=group.title;section.append(heading);
      const seen=new Set();
      for(const item of data.outline.filter(x=>x.page>=group.start&&x.page<=group.end)){
        if(seen.has(item.title))continue;seen.add(item.title);
        const a=document.createElement('a');a.href='/read/astro-guide/?page='+item.page;
        const title=document.createElement('span'),page=document.createElement('span');title.textContent=item.title;page.textContent=String(item.page).padStart(2,'0');a.append(title,page);section.append(a);
      }
      host.append(section);
    }
  }).finally(()=>clearTimeout(timeout)).catch(() => {host.textContent='目录暂未加载成功，请刷新重试；也可以直接在线阅读或下载 PDF。';});
})();
