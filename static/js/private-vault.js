// private-vault.js — 浏览器端 PBKDF2 + AES-256-GCM 实时解密

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  const app = document.getElementById('private-app');
  if (!app) return;

  const vaultUrl = app.getAttribute('data-vault-url') || '/static/data/private-vault.json';
  const SESSION_KEY = 'chdwql_private_vault_pwd';

  const lockView = document.getElementById('vault-lock-view');
  const listView = document.getElementById('vault-list-view');
  const articleView = document.getElementById('vault-article-view');

  const form = document.getElementById('vault-unlock-form');
  const pwdInput = document.getElementById('vault-password');
  const submitBtn = document.getElementById('vault-submit-btn');
  const errorEl = document.getElementById('vault-error');

  const countEl = document.getElementById('vault-count');
  const postListEl = document.getElementById('vault-post-list');

  const articleTitleEl = document.getElementById('vault-article-title');
  const articleTagsEl = document.getElementById('vault-article-tags');
  const articleDateEl = document.getElementById('vault-article-date');
  const articleContentEl = document.getElementById('vault-article-content');

  const backBtn = document.getElementById('vault-back-btn');
  const lockBtn = document.getElementById('vault-lock-btn');
  const lockBtnArticle = document.getElementById('vault-lock-btn-article');

  let cachedPosts = [];
  let cachedVault = null;

  function base64ToBytes(b64) {
    const binStr = atob(b64);
    const bytes = new Uint8Array(binStr.length);
    for (let i = 0; i < binStr.length; i++) {
      bytes[i] = binStr.charCodeAt(i);
    }
    return bytes;
  }

  async function fetchVault() {
    if (cachedVault) return cachedVault;
    const res = await fetch(vaultUrl, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error('无法加载加密库文件');
    }
    cachedVault = await res.json();
    return cachedVault;
  }

  async function decryptVault(vault, password) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error('当前浏览器环境不支持 Web Crypto API（请通过 HTTPS 或 localhost 访问）');
    }

    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    const salt = base64ToBytes(vault.salt);
    const iv = base64ToBytes(vault.iv);
    const payload = base64ToBytes(vault.payload);

    const aesKey = await window.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt,
        iterations: vault.iterations || 100000,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      aesKey,
      payload
    );

    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decryptedBuffer));
  }

  function showLockView() {
    lockView.classList.remove('vault-hidden');
    listView.classList.add('vault-hidden');
    articleView.classList.add('vault-hidden');
    pwdInput.value = '';
    errorEl.textContent = '';
    window.dispatchEvent(new Event('scroll'));
  }

  function showListView() {
    lockView.classList.add('vault-hidden');
    listView.classList.remove('vault-hidden');
    articleView.classList.add('vault-hidden');
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.dispatchEvent(new Event('scroll'));
  }

  function showArticleView(post) {
    articleTitleEl.textContent = post.title || '无标题';
    articleDateEl.textContent = post.date || '';

    articleTagsEl.innerHTML = '';
    if (Array.isArray(post.tags)) {
      post.tags.forEach((tag) => {
        const span = document.createElement('span');
        span.className = 'tag-pill';
        span.textContent = `#${tag}`;
        articleTagsEl.appendChild(span);
      });
    }

    articleContentEl.innerHTML = post.html || '';

    lockView.classList.add('vault-hidden');
    listView.classList.add('vault-hidden');
    articleView.classList.remove('vault-hidden');

    if (post.slug) {
      history.replaceState(null, '', `#${encodeURIComponent(post.slug)}`);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
    window.dispatchEvent(new Event('scroll'));
  }

  function renderPostList(posts) {
    countEl.textContent = posts.length;
    postListEl.innerHTML = '';

    if (posts.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'vault-empty';
      empty.textContent = '私密空间里还没有文章。';
      postListEl.appendChild(empty);
      return;
    }

    posts.forEach((post) => {
      const li = document.createElement('li');
      li.className = 'post-item animate-in visible';

      const link = document.createElement('a');
      link.className = 'post-link';
      link.href = `#${encodeURIComponent(post.slug || '')}`;
      link.textContent = post.title || post.slug;
      link.addEventListener('click', (e) => {
        e.preventDefault();
        showArticleView(post);
      });

      const dateSpan = document.createElement('span');
      dateSpan.className = 'post-date';
      dateSpan.textContent = post.date || '';

      li.appendChild(link);
      li.appendChild(dateSpan);
      li.addEventListener('click', (e) => {
        if (e.target !== link) {
          showArticleView(post);
        }
      });

      postListEl.appendChild(li);
    });
  }

  async function tryUnlock(password, isAuto = false) {
    errorEl.textContent = '';
    if (!isAuto) {
      submitBtn.disabled = true;
      submitBtn.textContent = '解密中...';
    }

    try {
      const vault = await fetchVault();
      const data = await decryptVault(vault, password);
      cachedPosts = Array.isArray(data.posts) ? data.posts : [];
      sessionStorage.setItem(SESSION_KEY, password);

      renderPostList(cachedPosts);

      const hashSlug = decodeURIComponent(window.location.hash.replace(/^#/, ''));
      const matched = hashSlug ? cachedPosts.find((p) => p.slug === hashSlug) : null;
      if (matched) {
        showArticleView(matched);
      } else {
        showListView();
      }
    } catch (err) {
      if (isAuto) {
        sessionStorage.removeItem(SESSION_KEY);
      } else {
        errorEl.textContent =
          err.name === 'OperationError' ? '密码不正确，请重试' : err.message || '解密失败';
        form.classList.remove('vault-shake');
        void form.offsetWidth;
        form.classList.add('vault-shake');
      }
    } finally {
      if (!isAuto) {
        submitBtn.disabled = false;
        submitBtn.textContent = '解锁';
      }
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const pwd = pwdInput.value;
    if (!pwd) return;
    tryUnlock(pwd, false);
  });

  backBtn.addEventListener('click', showListView);

  const handleLock = () => {
    sessionStorage.removeItem(SESSION_KEY);
    cachedPosts = [];
    showLockView();
  };
  lockBtn.addEventListener('click', handleLock);
  lockBtnArticle.addEventListener('click', handleLock);

  // 如果当前标签页已解锁过，自动恢复
  const savedPwd = sessionStorage.getItem(SESSION_KEY);
  if (savedPwd) {
    tryUnlock(savedPwd, true);
  }
});
