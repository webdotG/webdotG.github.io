(function() {
  const lightbox = document.getElementById('lightbox');
  if (!lightbox || typeof lightbox.showModal !== 'function') return;

  const title = document.getElementById('lightbox-title');
  const img = document.createElement('img');
  img.className = 'lightbox-img';
  lightbox.append(img);
  let opener = null;

  // Открытие по клику на .thumb
  document.querySelectorAll('.project a.thumb').forEach(thumb => {
    thumb.setAttribute('aria-haspopup', 'dialog');
    thumb.addEventListener('click', e => {
      if(e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.defaultPrevented) return;
      const preview = thumb.querySelector('img');
      if(!preview || lightbox.open) return;
      e.preventDefault();
      opener = thumb;
      title.textContent = thumb.getAttribute('aria-label');
      img.alt = preview.alt;
      img.src = thumb.href;
      lightbox.showModal();
    });
  });

  lightbox.addEventListener('click', e => {
    if(e.target !== lightbox) return;
    const rect = lightbox.getBoundingClientRect();
    if(e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom){
      lightbox.close();
    }
  });

  lightbox.addEventListener('close', () => {
    opener?.focus();
    opener = null;
  });
})();
