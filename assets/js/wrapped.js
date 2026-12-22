(function() {
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var numberFormat = new Intl.NumberFormat('en-US');

  function countUp(el) {
    var target = Number(el.getAttribute('data-count'));
    if (reduceMotion || !target) return;
    var start = null;
    function step(now) {
      if (start === null) start = now;
      var progress = Math.min((now - start) / 1400, 1);
      el.textContent = numberFormat.format(Math.round(target * (1 - Math.pow(1 - progress, 3))));
      if (progress < 1) requestAnimationFrame(step);
    }
    el.textContent = '0';
    requestAnimationFrame(step);
  }

  var shareFiles = {};

  function loadShareFile(share) {
    var image = share.getAttribute('data-share-image');
    if (!image || shareFiles[image] || !window.File || !navigator.canShare) return;
    shareFiles[image] = fetch(image)
      .then(function(response) { return response.blob(); })
      .then(function(blob) {
        var file = new File([blob], image.split('/').filter(Boolean).slice(-2).join('-'), { type: blob.type });
        shareFiles[image] = navigator.canShare({ files: [file] }) ? file : null;
      })
      .catch(function() { shareFiles[image] = null; });
  }

  function showStep(atlas, button) {
    var step = Number(button.getAttribute('data-atlas-step'));
    atlas.querySelectorAll('[data-step]').forEach(function(el) {
      var own = Number(el.getAttribute('data-step'));
      if (el.classList.contains('map-ping')) {
        el.classList.toggle('is-off', own !== step);
      } else {
        el.classList.toggle('is-later', own > step);
        el.classList.toggle('is-new', own === step);
      }
    });
    atlas.querySelectorAll('[data-atlas-step]').forEach(function(other) {
      other.setAttribute('aria-pressed', String(other === button));
    });
    atlas.querySelector('[data-atlas-total]').textContent = button.getAttribute('data-total');
    atlas.querySelector('[data-atlas-caption]').textContent = button.getAttribute('data-caption');
  }

  function playAtlas(atlas) {
    var buttons = Array.prototype.slice.call(atlas.querySelectorAll('[data-atlas-step]'));
    var timer = null;
    buttons.forEach(function(button) {
      button.addEventListener('click', function() {
        clearTimeout(timer);
        atlas.querySelector('[data-atlas-caption]').setAttribute('aria-live', 'polite');
        showStep(atlas, button);
      });
    });
    if (reduceMotion || !buttons.length) return;
    function advance(i) {
      showStep(atlas, buttons[i]);
      if (i + 1 < buttons.length) timer = setTimeout(function() { advance(i + 1); }, 1100);
    }
    advance(0);
  }

  function reveal(slide) {
    slide.classList.add('is-visible');
    slide.querySelectorAll('[data-count]').forEach(countUp);
    slide.querySelectorAll('.share').forEach(loadShareFile);
    slide.querySelectorAll('[data-atlas]').forEach(playAtlas);
  }

  var slides = Array.prototype.slice.call(document.querySelectorAll('.slide'));
  var progress = document.querySelector('.progress');
  var segments = slides.map(function() {
    var segment = document.createElement('span');
    if (progress) progress.appendChild(segment);
    return segment;
  });
  var current = -1;

  var topbar = document.querySelector('.topbar');

  function currentIndex() {
    var line = window.innerHeight * 0.4;
    var index = 0;
    slides.forEach(function(slide, i) {
      if (slide.getBoundingClientRect().top <= line) index = i;
    });
    return index;
  }

  function tintTopbar(slide) {
    [topbar, progress].forEach(function(bar) {
      if (!bar) return;
      bar.style.setProperty('--seg', slide.style.getPropertyValue('--sub'));
      bar.style.setProperty('--seg-bg', slide.style.getPropertyValue('--bg'));
    });
  }

  function track(slide) {
    var index = slides.indexOf(slide);
    if (index === current) return;
    current = index;
    segments.forEach(function(segment, i) { segment.classList.toggle('is-done', i <= index); });
  }

  function watchLine(y, onCross) {
    var line = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (entry.isIntersecting) onCross(entry.target);
      });
    }, { rootMargin: -y + 'px 0px ' + (y + 1 - window.innerHeight) + 'px 0px' });
    slides.forEach(function(slide) { line.observe(slide); });
    return line;
  }

  var lines = [];
  var watchedHeight = 0;
  function watchLines() {
    if (!('IntersectionObserver' in window) || window.innerHeight === watchedHeight) return;
    watchedHeight = window.innerHeight;
    lines.forEach(function(line) { line.disconnect(); });
    lines = [
      watchLine(topbar ? Math.round(topbar.getBoundingClientRect().bottom) : 0, tintTopbar),
      watchLine(Math.round(watchedHeight * 0.4), track)
    ];
  }
  window.addEventListener('resize', watchLines);
  watchLines();

  var keySteps = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ' ': 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1 };
  document.addEventListener('keydown', function(e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.key === ' ' && e.target.closest && e.target.closest('button')) return;
    var step = keySteps[e.key];
    if (!step) return;
    if (e.key === ' ' && e.shiftKey) step = -1;
    var index = currentIndex();
    var rect = slides[index].getBoundingClientRect();
    if (step > 0 && rect.bottom > window.innerHeight + 2) return;
    if (step < 0 && rect.top < -2) return;
    var target = slides[Math.min(Math.max(index + step, 0), slides.length - 1)];
    if (target === slides[index]) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  });

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function(entries) {
      entries.forEach(function(entry) {
        if (!entry.isIntersecting) return;
        reveal(entry.target);
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -25% 0px' });
    slides.forEach(function(slide) { observer.observe(slide); });
  } else {
    slides.forEach(reveal);
  }

  document.querySelectorAll('[data-cards]').forEach(function(picker) {
    var share = picker.querySelector('.share');
    var download = picker.querySelector('[data-share-download]');

    function pick(input) {
      input.checked = true;
      share.setAttribute('data-share-image', input.getAttribute('data-image'));
      download.href = input.getAttribute('data-image');
      download.setAttribute('download', input.getAttribute('data-filename'));
      if (share.closest('.is-visible')) loadShareFile(share);
    }

    picker.addEventListener('change', function(e) { pick(e.target); });
    var restored = picker.querySelector('input:checked');
    if (restored) pick(restored);
    document.querySelectorAll('.share-jump').forEach(function(link) {
      link.addEventListener('click', function() {
        var input = picker.querySelector('input[value="' + link.getAttribute('data-card') + '"]');
        if (!input) return;
        pick(input);
        input.parentElement.parentElement.scrollLeft = input.parentElement.offsetLeft;
      });
    });
  });

  document.querySelectorAll('[data-quiz]').forEach(function(quiz) {
    var options = quiz.querySelectorAll('.quiz-option');
    var result = quiz.querySelector('.quiz-result');
    options.forEach(function(option) {
      option.addEventListener('click', function() {
        if (quiz.classList.contains('is-answered')) return;
        quiz.classList.add('is-answered');
        option.classList.add('is-picked');
        options.forEach(function(other) {
          other.setAttribute('aria-disabled', 'true');
          other.querySelector('.quiz-count').hidden = false;
        });
        var answer = quiz.querySelector('[data-answer]').getAttribute('data-answer');
        result.textContent = (option.hasAttribute('data-answer') ? 'Right! ' : 'Not quite. ') + 'It\u2019s ' + answer + '.';
        result.focus({ preventScroll: true });
      });
    });
  });

  document.querySelectorAll('.share').forEach(function(share) {
    var url = share.getAttribute('data-share-url');
    var text = share.getAttribute('data-share-text');
    var title = share.getAttribute('data-share-title');

    var nativeBtn = share.querySelector('[data-share-native]');
    if (nativeBtn && navigator.share) {
      nativeBtn.hidden = false;
      nativeBtn.addEventListener('pointerenter', function() { loadShareFile(share); });
      nativeBtn.addEventListener('click', function() {
        var file = shareFiles[share.getAttribute('data-share-image')];
        var data = file instanceof File
          ? { files: [file], title: title, text: text + ' ' + url }
          : { title: title, text: text, url: url };
        navigator.share(data).catch(function() {});
      });
    }

    var copyBtn = share.querySelector('[data-share-copy]');
    if (copyBtn) {
      var label = copyBtn.textContent;
      copyBtn.addEventListener('click', function() {
        function done() {
          copyBtn.textContent = copyBtn.getAttribute('data-done');
          setTimeout(function() { copyBtn.textContent = label; }, 2000);
        }
        if (navigator.clipboard) {
          navigator.clipboard.writeText(url).then(done, function() { window.prompt('Copy this link', url); });
        } else {
          window.prompt('Copy this link', url);
        }
      });
    }

    var mastodonBtn = share.querySelector('[data-share-mastodon]');
    if (mastodonBtn) {
      mastodonBtn.addEventListener('click', function() {
        var key = 'wrapped-mastodon-server';
        var saved = '';
        try { saved = localStorage.getItem(key) || ''; } catch (e) {}
        var input = window.prompt('Mastodon server, e.g. mastodon.social', saved);
        if (!input) return;
        var host = input.trim()
          .replace(/^https?:\/\//, '')
          .replace(/^@?[^@\/]+@/, '')
          .replace(/\/.*$/, '');
        if (!host) return;
        try { localStorage.setItem(key, host); } catch (e) {}
        window.open('https://' + host + '/share?text=' + encodeURIComponent(text + ' ' + url), '_blank', 'noopener');
      });
    }
  });
})();
