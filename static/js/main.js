// main.js — 现代化博客交互
// 不依赖任何第三方库

document.addEventListener('DOMContentLoaded', () => {
  'use strict';

  // 1. 代码块语言标识
  // 查找 .highlight > pre > code[data-lang]，为 pre 添加 'lang' 类和语言名类
  document.querySelectorAll('.highlight > pre').forEach(pre => {
    const code = pre.querySelector('code[data-lang]');
    if (code) {
      pre.classList.add('lang');
      pre.classList.add(code.getAttribute('data-lang'));
    }
  });

  // 2. 入场动画（Intersection Observer）
  // 监听 .animate-in 元素，当进入视口时添加 .visible 类
  const animateElements = document.querySelectorAll('.animate-in');
  if (animateElements.length > 0) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        }
      });
    }, {
      threshold: 0.1,
      rootMargin: '0px 0px -40px 0px'
    });
    animateElements.forEach(el => observer.observe(el));
  }

  // 3. 导航栏滚动效果
  // 滚动时给 .nav-glass 添加 .scrolled 类（增强毛玻璃效果）
  const nav = document.querySelector('.nav-glass');
  if (nav) {
    let lastScroll = 0;
    const handleScroll = () => {
      const currentScroll = window.scrollY;
      if (currentScroll > 20) {
        nav.classList.add('scrolled');
      } else {
        nav.classList.remove('scrolled');
      }
      lastScroll = currentScroll;
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll(); // 初始化
  }

  // 4. 阅读进度条
  // 仅在存在 .progress-bar 的页面（文章页）启用
  const progressBar = document.querySelector('.progress-bar');
  if (progressBar) {
    const updateProgress = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
      progressBar.style.width = Math.min(progress, 100) + '%';
    };
    window.addEventListener('scroll', updateProgress, { passive: true });
    updateProgress(); // 初始化
  }

  // 5. 平滑滚动
  document.documentElement.style.scrollBehavior = 'smooth';

  // 6. 浅色/暗色主题切换逻辑
  const themeToggleBtn = document.getElementById('theme-toggle');
  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const currentTheme = document.documentElement.getAttribute('data-theme');
      const targetTheme = currentTheme === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', targetTheme);
      localStorage.setItem('theme', targetTheme);
    });
  }
});
