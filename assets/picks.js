(function () {
  var box = document.getElementById('picks');

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    if (text) node.textContent = text;
    return node;
  }

  function allowed(value, image) {
    try {
      var u = new URL(value);
      return u.protocol === 'https:' && !u.username && !u.password && !u.port &&
        (image ? /(^|\.)rakuten\.co\.jp$/.test(u.hostname) || u.hostname === 'image.rakuten.co.jp' :
          ['hb.afl.rakuten.co.jp', 'a.r10.to', 'r10.to'].includes(u.hostname) && u.pathname !== '/');
    } catch (e) {
      return false;
    }
  }

  fetch('picks.json', { cache: 'no-cache' })
    .then(function (res) { if (!res.ok) throw new Error('catalog'); return res.json(); })
    .then(function (data) {
      var items = (data && Array.isArray(data.items)) ? data.items : [];
      var limit = parseInt(box.getAttribute('data-limit') || '0', 10);
      items = items.filter(function (item) { return item && allowed(item.url); });
      if (limit > 0) items = items.slice(0, limit);
      var updated = document.getElementById('picks-updated');
      if (updated && data && data.updated) updated.textContent = '最終更新：' + data.updated;
      box.textContent = '';
      if (items.length === 0) {
        box.appendChild(el('p', { 'class': 'muted' }, '現在、掲載準備中です。'));
        return;
      }
      function appendCard(item) {
        var card = el('div', { 'class': 'pick' });
        if (item.image && allowed(item.image, true)) {
          var imgLink = el('a', { href: item.url, target: '_blank', rel: 'sponsored noopener' });
          imgLink.appendChild(el('img', { src: item.image, alt: item.title || '', loading: 'lazy' }));
          card.appendChild(imgLink);
        }
        card.appendChild(el('span', { 'class': 'tag' }, 'PR'));
        if (item.code) card.appendChild(el('span', { 'class': 'number' }, '商品番号 ' + item.code));
        card.appendChild(el('strong', {}, item.title || '商品'));
        if (typeof item.price === 'number' && item.price > 0) {
          card.appendChild(el('span', { 'class': 'price' }, '¥' + item.price.toLocaleString('ja-JP') + '（掲載時）'));
        }
        if (item.comment) card.appendChild(el('span', { 'class': 'muted' }, item.comment));
        var meta = [item.shop, item.videoDate ? 'TikTok ' + item.videoDate : item.date ? item.date + ' 紹介' : ''].filter(Boolean).join('｜');
        if (meta) card.appendChild(el('span', { 'class': 'muted small' }, meta));
        var link = el('a', { 'class': 'buy', href: item.url, target: '_blank', rel: 'sponsored noopener' }, '楽天市場で見る');
        if (item.shop && !/rakuten/.test(item.url)) link.textContent = item.shop + 'で見る';
        card.appendChild(link);
        box.appendChild(card);
      }
      var query = document.getElementById('pick-query');
      if (!query) { items.forEach(appendCard); return; }
      var filter = document.getElementById('pick-tiktok');
      var clear = document.getElementById('pick-reset');
      var count = document.getElementById('pick-count');
      var more = document.getElementById('pick-more');
      var matches;
      var shown;
      function normalized(s) { return String(s || '').normalize('NFKC').toLowerCase().trim(); }
      function showMore() {
        matches.slice(shown, shown + 16).forEach(appendCard);
        shown = Math.min(matches.length, shown + 16);
        more.hidden = shown >= matches.length;
        count.textContent = matches.length ? matches.length + '件中 ' + shown + '件を表示' : '該当する商品がありません。商品番号や検索条件をご確認ください。';
      }
      function search() {
        var words = normalized(query.value).replace(/^商品番号\s*[:#]?\s*/, '').split(/\s+/);
        matches = items.filter(function (item) {
          var target = normalized([item.code, item.title, item.shop].join(' '));
          return (!filter.checked || item.videoDate) && words.every(function (word) { return target.includes(word); });
        });
        if (filter.checked) matches.sort(function (a, b) { return b.videoDate.localeCompare(a.videoDate); });
        clear.hidden = !filter.checked && !query.value;
        box.textContent = '';
        shown = 0;
        showMore();
      }
      var code = new URLSearchParams(location.search).get('item');
      if (/^[0-9a-f]{8}$/i.test(code || '')) query.value = code;
      query.addEventListener('input', search);
      filter.addEventListener('change', search);
      clear.addEventListener('click', function () { query.value = ''; filter.checked = false; search(); query.focus(); });
      more.addEventListener('click', showMore);
      search();
    })
    .catch(function () {
      box.textContent = '';
      box.appendChild(el('p', { 'class': 'muted' }, 'アイテム一覧を読み込めませんでした。'));
    });
})();
