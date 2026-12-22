function getFlagEmoji(countryCode) {
  if (!countryCode) return '';
  return countryCode
    .toUpperCase()
    .split('')
    .map(function(char) { return String.fromCodePoint(127397 + char.charCodeAt(0)); })
    .join('');
}

document.addEventListener('DOMContentLoaded', function() {
  document.querySelectorAll('h2').forEach(function(h2) {
    var ul = h2.nextElementSibling;
    if (ul && ul.tagName === 'UL') {
      var count = ul.querySelectorAll('li').length;
      h2.addEventListener('mouseenter', function() {
        if (!h2.querySelector('.book-count')) {
          var span = document.createElement('span');
          span.className = 'book-count';
          span.textContent = '(' + count + ' book' + (count !== 1 ? 's' : '') + ')';
          h2.appendChild(span);
        }
      });
      h2.addEventListener('mouseleave', function() {
        var span = h2.querySelector('.book-count');
        if (span) span.remove();
      });
      var yearToggle = h2.querySelector('.year-toggle') || h2;
      yearToggle.addEventListener('click', function(e) {
        e.stopPropagation();
        if (activeYear === h2) {
          clearFilter();
        } else {
          filterByYear(h2);
        }
      });
    }
  });

  var activeAuthor = null;
  var activeAuthorName = null;
  var activeCountry = null;
  var activeYear = null;
  var activeTag = null;
  var mapIframe = document.querySelector('#map-panel iframe');
  var countMode = document.querySelector('.count-mode');
  var lastMapMsg = null;
  var viewInHash = false;
  var tagKinds = ['type', 'tags', 'decade'];
  var statsScope = document.getElementById('stats-scope');

  function canonicalAuthor(name) {
    return (typeof authorNames !== 'undefined' && authorNames[name.toLowerCase()]) || name;
  }

  function mapAuthorNames(name) {
    name = canonicalAuthor(name);
    return (typeof authorMapNames !== 'undefined' && authorMapNames[name.toLowerCase()]) || [name];
  }

  function setStatsScope(scope) {
    if (!statsScope) return;
    statsScope.value = scope;
    if (!statsScope.value) statsScope.value = 'all';
    scope = statsScope.value;
    hideTooltip();
    document.querySelectorAll('[data-stats-scope]').forEach(function(el) {
      el.hidden = el.getAttribute('data-stats-scope') !== scope;
    });
    document.querySelectorAll('#panel-stats [data-year-id]').forEach(function(el) {
      el.setAttribute('aria-pressed', String(el.getAttribute('data-year-id') === scope));
    });
  }

  function statsYear() {
    return statsScope && statsScope.value !== 'all' ? document.getElementById(statsScope.value) : null;
  }

  function isActiveTag(kind, value) {
    return Boolean(activeTag) && activeTag.kind === kind && activeTag.value === value;
  }

  function tagLabel(tag) {
    if (tag.kind === 'decade') {
      var before = /^before-(\d+)$/.exec(tag.value);
      return 'Published: ' + (before ? 'before ' + before[1] : tag.value + 's');
    }
    return (tag.kind === 'type' ? 'Type: ' : 'Tag: ') + tag.value;
  }

  function updateFilterState() {
    var parts = [];
    if (activeAuthor) parts.push('Author: ' + activeAuthorName.replace(/'/g, '\u2019'));
    if (activeCountry) parts.push('Country: ' + activeCountry);
    if (activeYear) parts.push('Year: ' + activeYear.querySelector('.year-toggle').textContent);
    if (activeTag) parts.push(tagLabel(activeTag));
    var filtered = parts.length > 0;
    if (filtered) {
      var count = document.querySelectorAll('.book-list > ul:not(.filtered-out) > li:not(.filtered-out)').length;
      parts.push(count + ' book' + (count !== 1 ? 's' : ''));
    }
    document.querySelectorAll('[data-filter-status]').forEach(function(el) {
      el.hidden = !filtered;
      el.querySelector('[data-filter-summary]').textContent = parts.join(' · ');
    });
    document.querySelectorAll('#panel-stats [data-author]').forEach(function(el) {
      var year = el.getAttribute('data-author-year');
      var selected = activeAuthor === el.getAttribute('data-author') && (!year || (activeYear && activeYear.id === year));
      el.setAttribute('aria-pressed', String(Boolean(selected)));
    });
    document.querySelectorAll('#panel-stats [data-tag-kind]').forEach(function(el) {
      el.setAttribute('aria-pressed', String(isActiveTag(el.getAttribute('data-tag-kind'), el.getAttribute('data-tag'))));
    });
    document.querySelectorAll('#panel-stats [data-country], .book-author-flag').forEach(function(el) {
      var year = el.getAttribute('data-country-year');
      var selected = activeCountry === el.getAttribute('data-country') && (!year || (activeYear && activeYear.id === year));
      el.setAttribute('aria-pressed', String(Boolean(selected)));
    });
    syncHash();
  }

  function sendToMap(msg) {
    lastMapMsg = msg;
    if (mapIframe && mapIframe.contentWindow) {
      mapIframe.contentWindow.postMessage(msg, '*');
    }
  }

  function resetFilter() {
    activeAuthor = null;
    activeAuthorName = null;
    activeCountry = null;
    activeYear = null;
    activeTag = null;
    document.querySelector('.book-list').classList.remove('meta-filter');
    document.querySelectorAll('.tag.highlighted').forEach(function(t) {
      t.classList.remove('highlighted');
      t.setAttribute('aria-pressed', 'false');
    });
    document.querySelectorAll('.author.highlighted').forEach(function(a) {
      a.classList.remove('highlighted');
      a.setAttribute('aria-pressed', 'false');
      a.querySelectorAll('.author-count').forEach(function(s) { s.remove(); });
      a.querySelectorAll('.author-flag').forEach(function(s) { s.remove(); });
    });
    document.querySelectorAll('.year-toggle[aria-pressed="true"]').forEach(function(b) {
      b.setAttribute('aria-pressed', 'false');
    });
    document.querySelectorAll('.book-list > ul > li').forEach(function(li) {
      li.classList.remove('filtered-out');
    });
    document.querySelectorAll('.book-list > ul').forEach(function(ul) {
      ul.classList.remove('filtered-out');
    });
    document.querySelectorAll('.book-list h2').forEach(function(h2) {
      h2.classList.remove('filtered-out', 'year-active');
    });
  }

  function clearFilter(fromMessage) {
    resetFilter();
    setStatsScope('all');
    updateFilterState();
    if (!fromMessage) {
      sendToMap({ type: 'clear' });
    }
  }

  function filterByYear(h2) {
    resetFilter();
    var ul = h2.nextElementSibling;
    if (!ul || ul.tagName !== 'UL') return;

    applyYearFilter(h2);
    updateFilterState();

    var authors = [];
    ul.querySelectorAll('.author').forEach(function(el) {
      mapAuthorNames(el.getAttribute('data-name')).forEach(function(name) {
        if (authors.indexOf(name) === -1) authors.push(name);
      });
    });

    sendToMap({ type: 'filterAuthors', authors: authors });
  }

  function applyYearFilter(h2) {
    activeYear = h2;
    setStatsScope(h2.id);
    document.querySelectorAll('.book-list h2').forEach(function(other) {
      if (other === h2) return;
      other.classList.add('filtered-out');
      var otherUl = other.nextElementSibling;
      if (otherUl && otherUl.tagName === 'UL') {
        otherUl.classList.add('filtered-out');
      }
    });

    h2.classList.add('year-active');
    var yearToggle = h2.querySelector('.year-toggle');
    if (yearToggle) yearToggle.setAttribute('aria-pressed', 'true');
  }

  function hideNonMatchingBooks(authorKeys) {
    document.querySelectorAll('.book-list > ul > li').forEach(function(li) {
      if (!matchingAuthors(li, authorKeys).length) {
        li.classList.add('filtered-out');
      }
    });
    hideEmptyYears();
  }

  function hideEmptyYears() {
    document.querySelectorAll('.book-list h2').forEach(function(h2) {
      var ul = h2.nextElementSibling;
      if (ul && ul.tagName === 'UL') {
        if (ul.querySelectorAll('li:not(.filtered-out)').length === 0) {
          h2.classList.add('filtered-out');
        }
      }
    });
  }

  function matchingAuthors(root, authorKeys) {
    return Array.prototype.filter.call(root.querySelectorAll('.author'), function(el) {
      return authorKeys.indexOf(el.getAttribute('data-author')) !== -1;
    });
  }

  function filterByTag(kind, value, year) {
    resetFilter();
    activeTag = { kind: kind, value: value };
    document.querySelector('.book-list').classList.add('meta-filter');

    var selector = '[data-' + kind + '~="' + value + '"]';
    document.querySelectorAll('.book-list > ul > li').forEach(function(li) {
      if (!li.matches(selector)) {
        li.classList.add('filtered-out');
      }
    });
    hideEmptyYears();

    document.querySelectorAll('.tag[data-tag-kind="' + kind + '"][data-tag="' + value + '"]').forEach(function(t) {
      t.classList.add('highlighted');
      t.setAttribute('aria-pressed', 'true');
    });
    if (year) {
      applyYearFilter(year);
    } else {
      setStatsScope('all');
    }
    updateFilterState();

    var authors = [];
    document.querySelectorAll('.book-list > ul:not(.filtered-out) > li:not(.filtered-out) .author').forEach(function(el) {
      mapAuthorNames(el.getAttribute('data-name')).forEach(function(name) {
        if (authors.indexOf(name) === -1) authors.push(name);
      });
    });

    sendToMap({ type: 'filterAuthors', authors: authors });
  }

  function decorateAuthors(matches, authorName) {
    var count = matches.length;
    var countries = authorCountries[authorName] || [];
    matches.forEach(function(a) {
      a.classList.add('highlighted');
      a.setAttribute('aria-pressed', 'true');
      if (count > 1) {
        var countSpan = document.createElement('span');
        countSpan.className = 'author-count';
        countSpan.textContent = ' (' + count + ' books)';
        a.appendChild(countSpan);
      }
      countries.forEach(function(country) {
        var code = countryToCode[country];
        if (code) {
          var flagSpan = document.createElement('span');
          flagSpan.className = 'author-flag';
          flagSpan.textContent = getFlagEmoji(code);
          flagSpan.title = country;
          flagSpan.setAttribute('role', 'img');
          flagSpan.setAttribute('aria-label', country);
          a.appendChild(flagSpan);
        } else {
          var countrySpan = document.createElement('span');
          countrySpan.className = 'author-count';
          countrySpan.textContent = ' (' + country + ')';
          a.appendChild(countrySpan);
        }
      });
    });
  }

  function filterByAuthor(authorName, fromMessage, year) {
    authorName = canonicalAuthor(authorName);
    var author = authorName.toLowerCase();
    resetFilter();
    activeAuthor = author;
    activeAuthorName = authorName;

    var root = year ? year.nextElementSibling : document;
    var matches = matchingAuthors(root, [author]);
    decorateAuthors(matches, authorName);
    hideNonMatchingBooks([author]);
    if (year) {
      applyYearFilter(year);
    } else {
      setStatsScope('all');
    }
    updateFilterState();

    if (!fromMessage) {
      var names = mapAuthorNames(authorName);
      sendToMap(names.length === 1 ? { type: 'filterAuthor', author: names[0] } : { type: 'filterAuthors', authors: names });
    }
  }

  function filterByCountry(country, fromMessage, year) {
    resetFilter();
    activeCountry = country;

    var matchingKeys = [];
    for (var name in authorCountries) {
      var list = authorCountries[name] || [];
      if (list.indexOf(country) !== -1) {
        matchingKeys.push(name.toLowerCase());
      }
    }

    var root = year ? year.nextElementSibling : document;
    matchingAuthors(root, matchingKeys).forEach(function(a) {
      a.classList.add('highlighted');
      a.setAttribute('aria-pressed', 'true');
    });

    hideNonMatchingBooks(matchingKeys);
    if (year) {
      applyYearFilter(year);
    } else {
      setStatsScope('all');
    }
    updateFilterState();

    if (!fromMessage) {
      sendToMap({ type: 'filterCountry', country: country });
    }
  }

  document.querySelectorAll('.author').forEach(function(el) {
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      var author = this.getAttribute('data-author');
      if (activeAuthor === author) {
        clearFilter();
        return;
      }
      filterByAuthor(this.getAttribute('data-name'), false);
    });
  });

  document.querySelectorAll('.book-list li > button.book-title').forEach(function(title) {
    var li = title.parentElement;
    title.addEventListener('click', function(e) {
      e.stopPropagation();
      title.setAttribute('aria-expanded', String(li.classList.toggle('meta-open')));
    });
  });

  document.querySelectorAll('.book-list li > .book-cover').forEach(function(cover) {
    cover.parentElement.querySelectorAll(':scope > .author').forEach(function(a) {
      var countries = (authorCountries[a.getAttribute('data-name')] || []).filter(function(c) {
        return countryToCode[c];
      });
      if (!countries.length) return;
      var flags = document.createElement('span');
      flags.className = 'book-author-flags';
      countries.forEach(function(country) {
        var flag = document.createElement('button');
        flag.type = 'button';
        flag.className = 'book-author-flag';
        flag.textContent = getFlagEmoji(countryToCode[country]);
        flag.title = country;
        flag.setAttribute('data-country', country);
        flag.setAttribute('aria-label', 'Filter by ' + country);
        flag.setAttribute('aria-pressed', 'false');
        flag.addEventListener('click', function(e) {
          e.stopPropagation();
          if (activeCountry === country) {
            clearFilter();
          } else {
            filterByCountry(country, false);
          }
        });
        flags.appendChild(flag);
      });
      a.after(flags);
    });
  });

  function closeOpenBooks() {
    document.querySelectorAll('.book-list li.meta-open').forEach(function(li) {
      li.classList.remove('meta-open');
      li.querySelector('.book-title').setAttribute('aria-expanded', 'false');
    });
  }

  // Capture phase: author and tag buttons stop propagation, which would otherwise keep a book open
  document.addEventListener('click', function(e) {
    if (!e.target.closest('.book-list li.meta-open')) closeOpenBooks();
  }, true);

  document.querySelectorAll('[data-tag-kind][data-tag]').forEach(function(el) {
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      var kind = this.getAttribute('data-tag-kind');
      var value = this.getAttribute('data-tag');
      if (isActiveTag(kind, value)) {
        clearFilter();
      } else {
        filterByTag(kind, value);
      }
    });
  });

  document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape') return;
    closeOpenBooks();
    if (activeAuthor || activeCountry || activeYear || activeTag) {
      clearFilter();
    }
  });

  window.addEventListener('message', function(e) {
    var data = e.data;
    if (!data || !data.type) return;
    if (data.type === 'countMode' && mapIframe && e.source === mapIframe.contentWindow) {
      if (data.mode !== 'authors' && data.mode !== 'books') return;
      countMode.querySelectorAll('button').forEach(function(button) {
        button.setAttribute('aria-pressed', String(button.dataset.mode === data.mode));
      });
      countMode.hidden = false;
    } else if (data.type === 'filterCountry' && data.country) {
      filterByCountry(data.country, true);
    } else if (data.type === 'filterAuthor' && data.author) {
      filterByAuthor(data.author, true);
    } else if (data.type === 'clear') {
      clearFilter(true);
    }
  });

  document.querySelectorAll('[data-clear-filter]').forEach(function(el) {
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      var target = this.closest('#map-panel') ? statsScope : document.querySelector('.year-toggle');
      clearFilter();
      if (target) target.focus();
    });
  });

  if (statsScope) {
    statsScope.parentElement.addEventListener('click', function(e) {
      e.stopPropagation();
    });
    statsScope.addEventListener('change', function() {
      var year = statsYear();
      if (year) {
        filterByYear(year);
      } else {
        clearFilter();
      }
    });
  }

  document.querySelectorAll('#panel-stats [data-author]').forEach(function(el) {
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      var yearId = this.getAttribute('data-author-year');
      var year = yearId ? document.getElementById(yearId) : statsYear();
      if (activeAuthor === this.getAttribute('data-author') && activeYear === year) {
        clearFilter();
        return;
      }
      filterByAuthor(this.getAttribute('data-name'), false, year);
    });
  });

  document.querySelectorAll('#panel-stats [data-year-id]').forEach(function(el) {
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      var h2 = document.getElementById(this.getAttribute('data-year-id'));
      if (!h2) return;
      if (activeYear === h2) {
        clearFilter();
      } else {
        filterByYear(h2);
      }
    });
  });

  document.querySelectorAll('#panel-stats [data-country]').forEach(function(el) {
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      var country = this.getAttribute('data-country');
      var yearId = this.getAttribute('data-country-year');
      var year = yearId ? document.getElementById(yearId) : statsYear();
      if (activeCountry === country && activeYear === year) {
        clearFilter();
      } else {
        filterByCountry(country, false, year);
      }
      var mapTab = document.getElementById('tab-map');
      if (mapTab && this.hasAttribute('data-show-map')) {
        viewInHash = true;
        selectTab(mapTab);
        syncHash();
        mapTab.focus();
      }
    });
  });

  var tooltip = document.getElementById('stat-tooltip');
  var tooltipTarget = null;
  var tooltipPinned = false;

  function setHeatAxes(el, on) {
    var cell = el.closest('td');
    if (!cell) return;
    var table = cell.closest('table');
    [cell.parentElement.cells[0], table.tHead.rows[0].cells[cell.cellIndex]].forEach(function(th) {
      if (th) th.classList.toggle('is-hover', on);
    });
  }

  function showTooltip(el) {
    if (tooltipTarget && tooltipTarget !== el) {
      setHeatAxes(tooltipTarget, false);
      tooltipTarget.removeAttribute('aria-describedby');
    }
    tooltipTarget = el;
    el.setAttribute('aria-describedby', tooltip.id);
    tooltip.textContent = '';
    var value = document.createElement('strong');
    value.textContent = el.getAttribute('data-tip-value');
    var label = document.createElement('div');
    label.className = 'stat-tooltip-label';
    label.textContent = el.getAttribute('data-tip-label');
    tooltip.appendChild(value);
    tooltip.appendChild(label);
    JSON.parse(el.getAttribute('data-tip-detail') || '[]').forEach(function(line) {
      var row = document.createElement('div');
      row.className = 'stat-tooltip-detail';
      row.textContent = line;
      tooltip.appendChild(row);
    });
    tooltip.hidden = false;
    setHeatAxes(el, true);
    positionTooltip(el);
  }

  function positionTooltip(el) {
    var rect = el.getBoundingClientRect();
    var tipRect = tooltip.getBoundingClientRect();
    var left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipRect.width - 8));
    var top = rect.top - tipRect.height - 8;
    if (top < 8) top = rect.bottom + 8;
    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
  }

  function hideTooltip() {
    if (!tooltip || tooltip.hidden) return;
    tooltip.hidden = true;
    tooltipPinned = false;
    if (tooltipTarget) {
      setHeatAxes(tooltipTarget, false);
      tooltipTarget.removeAttribute('aria-describedby');
    }
    tooltipTarget = null;
  }

  document.querySelectorAll('#panel-stats [data-tip-value]').forEach(function(el) {
    el.addEventListener('pointerenter', function(e) {
      if (e.pointerType === 'mouse' && !tooltipPinned) showTooltip(el);
    });
    el.addEventListener('pointerleave', function(e) {
      if (e.pointerType === 'mouse' && !tooltipPinned) hideTooltip();
    });
    el.addEventListener('focus', function() {
      tooltipPinned = false;
      showTooltip(el);
    });
    el.addEventListener('blur', function() {
      hideTooltip();
    });
    el.addEventListener('click', function(e) {
      e.stopPropagation();
      if (el.closest('[hidden]')) return;
      if (tooltipPinned && tooltipTarget === el) {
        hideTooltip();
        return;
      }
      showTooltip(el);
      tooltipPinned = true;
    });
  });

  if (tooltip) {
    document.addEventListener('click', hideTooltip);
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') hideTooltip();
    });
    document.getElementById('panel-stats').addEventListener('scroll', function() {
      if (!tooltipTarget) return;
      var focused = document.activeElement;
      if (!tooltipPinned && this.contains(focused) && focused.hasAttribute('data-tip-value')) {
        var anchor = focused.getBoundingClientRect();
        var panel = this.getBoundingClientRect();
        if (anchor.bottom > panel.top && anchor.top < panel.bottom) {
          if (tooltipTarget === focused) positionTooltip(focused);
          else showTooltip(focused);
          return;
        }
      }
      hideTooltip();
    });
    window.addEventListener('resize', hideTooltip);
  }

  var tabs = Array.prototype.slice.call(document.querySelectorAll('.panel-tab'));

  function selectTab(tab) {
    hideTooltip();
    tabs.forEach(function(t) {
      var selected = t === tab;
      t.setAttribute('aria-selected', selected ? 'true' : 'false');
      t.tabIndex = selected ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !selected;
    });
  }

  tabs.forEach(function(tab, i) {
    tab.addEventListener('click', function(e) {
      e.stopPropagation();
      viewInHash = true;
      selectTab(tab);
      syncHash();
    });
    tab.addEventListener('keydown', function(e) {
      var step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      var next = tabs[(i + step + tabs.length) % tabs.length];
      viewInHash = true;
      selectTab(next);
      syncHash();
      next.focus();
    });
  });

  var mapPanel = document.getElementById('map-panel');
  var mapToggleBtn = document.getElementById('map-toggle-btn');
  var mapCloseBtn = document.getElementById('map-close-btn');

  if (mapToggleBtn) {
    mapToggleBtn.addEventListener('click', function() {
      mapPanel.classList.add('visible');
      viewInHash = true;
      syncHash();
    });
  }

  if (mapCloseBtn) {
    mapCloseBtn.addEventListener('click', function() {
      mapPanel.classList.remove('visible');
      viewInHash = false;
      syncHash();
    });
  }

  function currentView() {
    var panel = document.querySelector('.panel-view:not([hidden])');
    return panel ? panel.id.replace(/^panel-/, '') : null;
  }

  function syncHash() {
    var params = new URLSearchParams();
    var view = viewInHash && currentView();
    if (view) params.set('view', view);
    if (activeYear) params.set('year', activeYear.id);
    if (activeAuthorName) params.set('author', activeAuthorName);
    if (activeCountry) params.set('country', activeCountry);
    if (activeTag) params.set(activeTag.kind, activeTag.value);
    var hash = params.toString();
    history.replaceState(null, '', hash ? '#' + hash : location.pathname + location.search);
  }

  function showView(view) {
    var tab = view && document.getElementById('tab-' + view);
    if (tabs.indexOf(tab) !== -1) {
      selectTab(tab);
    } else if (tabs.length) {
      selectTab(tabs[0]);
    }
    viewInHash = Boolean(view && document.getElementById('panel-' + view));
    if (mapPanel) mapPanel.classList.toggle('visible', viewInHash);
  }

  function yearHeading(id) {
    var h2 = id && document.getElementById(id);
    return h2 && h2.matches('.book-list h2') ? h2 : null;
  }

  function tagExists(kind, value) {
    return Array.prototype.some.call(document.querySelectorAll('[data-tag-kind="' + kind + '"]'), function(el) {
      return el.getAttribute('data-tag') === value;
    });
  }

  function applyHash() {
    var raw = location.hash.slice(1);
    var params = new URLSearchParams(raw && raw.indexOf('=') === -1 ? 'year=' + raw : raw);
    showView(params.get('view'));
    var year = yearHeading(params.get('year'));
    var tagKind = tagKinds.filter(function(kind) {
      return params.has(kind) && tagExists(kind, params.get(kind));
    })[0];
    if (tagKind) {
      filterByTag(tagKind, params.get(tagKind), year);
    } else if (params.get('author')) {
      filterByAuthor(params.get('author'), false, year);
    } else if (params.get('country')) {
      filterByCountry(params.get('country'), false, year);
    } else if (year) {
      filterByYear(year);
    } else {
      clearFilter();
    }
  }

  if (mapIframe) {
    function requestCountMode() {
      countMode.hidden = true;
      mapIframe.contentWindow.postMessage({ type: 'requestCountMode' }, '*');
    }
    countMode.querySelectorAll('button').forEach(function(button) {
      button.addEventListener('click', function() {
        mapIframe.contentWindow.postMessage({ type: 'setCountMode', mode: button.dataset.mode }, '*');
      });
    });
    mapIframe.addEventListener('load', function() {
      requestCountMode();
      if (lastMapMsg) sendToMap(lastMapMsg);
    });
    requestCountMode();
  }

  window.addEventListener('hashchange', applyHash);
  applyHash();
});
