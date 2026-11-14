// Generated from the main site's INDEX controller by tools/build-articles.py.
(()=>{'use strict';
const $=(s,r=document)=>r?.querySelector(s), $$=(s,r=document)=>[...(r?.querySelectorAll(s)||[])];
const motion=matchMedia('(prefers-reduced-motion:reduce)');let reducedMotion=motion.matches;
motion.addEventListener('change',e=>reducedMotion=e.matches);
const recordInteraction=()=>{};

  const siteIndex = $('#site-index');
  const indexPanel = $('.index-panel', siteIndex);
  const indexPreview = $('.index-preview img', siteIndex);
  const indexCount = $('[data-index-count]', siteIndex);
  const indexName = $('[data-index-name]', siteIndex);
  let indexReturnFocus = null;
  let indexPreviewRequest = 0;
  let indexFocusTimer = 0;
  let indexPreviewImage = null;
  let indexPreviewLink = $('.index-nav a.is-current', siteIndex) || $('.index-nav a', siteIndex);
  function clearIndexPreview() {
    ++indexPreviewRequest;
    if (indexPreviewImage) {
      indexPreviewImage.onload = indexPreviewImage.onerror = null;
      indexPreviewImage.removeAttribute('src');
      indexPreviewImage = null;
    }
    indexPreview?.classList.remove('is-changing');
  }

  function openIndex(event) {
    const alreadyOpen = siteIndex.classList.contains('is-open');
    indexReturnFocus = event?.currentTarget || document.activeElement;
    siteIndex.classList.add('is-open');
    siteIndex.setAttribute('aria-hidden', 'false');
    document.body.classList.add('index-open');
    if (!alreadyOpen) recordInteraction('index-open', 'index', '打开 INDEX', 'index', event);
    updateIndexPreview(indexPreviewLink);
    clearTimeout(indexFocusTimer);
    indexFocusTimer = setTimeout(() => {
      if (siteIndex.classList.contains('is-open')) $('[data-index-close]:not(.index-backdrop)', siteIndex)?.focus();
    }, reducedMotion ? 0 : 140);
  }

  function closeIndex({ restoreFocus = true } = {}) {
    clearTimeout(indexFocusTimer);
    clearIndexPreview();
    siteIndex.classList.remove('is-open');
    siteIndex.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('index-open');
    if (restoreFocus) indexReturnFocus?.focus?.();
  }

  function updateIndexPreview(link) {
    if (!link || !indexPreview) return;
    indexPreviewLink = link;
    if (!siteIndex.classList.contains('is-open') || !indexPreview.closest('.index-preview').getClientRects().length) {
      clearIndexPreview();
      return;
    }
    indexCount.textContent = $('span', link)?.textContent || '';
    indexName.textContent = $('b', link)?.textContent || '';
    const source = link.dataset.preview;
    indexPreview.closest('.index-preview').classList.toggle('is-publication', link.dataset.previewKind === 'publication');
    const position = link.dataset.previewPosition || 'center';
    if (!source) return;
    if (indexPreview.getAttribute('src') === source) {
      clearIndexPreview();
      indexPreview.style.setProperty('--index-preview-position', position);
      return;
    }
    if (indexPreviewImage?.getAttribute('src') === source) return;
    clearIndexPreview();
    const request = indexPreviewRequest;
    indexPreview.classList.add('is-changing');
    const preload = indexPreviewImage = new Image();
    preload.onload = () => {
      if (request !== indexPreviewRequest) return;
      indexPreviewImage = null;
      indexPreview.src = source;
      indexPreview.style.setProperty('--index-preview-position', position);
      requestAnimationFrame(() => indexPreview.classList.remove('is-changing'));
    };
    preload.onerror = () => {
      if (request === indexPreviewRequest) {
        indexPreviewImage = null;
        indexPreview.classList.remove('is-changing');
      }
    };
    preload.src = source;
  }

  $$('[data-index-open]').forEach(button => button.addEventListener('click', openIndex));
  $$('[data-index-close]', siteIndex).forEach(button => button.addEventListener('click', () => closeIndex()));
  $$('[data-index-link]', siteIndex).forEach(link => {
    link.addEventListener('pointerenter', () => updateIndexPreview(link));
    link.addEventListener('focus', () => updateIndexPreview(link));
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && siteIndex.classList.contains('is-open')) {
      event.preventDefault();
      closeIndex();
      return;
    }
    if (event.key !== 'Tab' || !siteIndex.classList.contains('is-open')) return;
    const focusable = $$('a[href], button:not([disabled]):not([tabindex="-1"])', indexPanel);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  });

  
})();
