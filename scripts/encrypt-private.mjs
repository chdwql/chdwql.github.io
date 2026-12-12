#!/usr/bin/env node
/**
 * 私密文章本地加密脚本
 * 将 _private_src/*.md 解析并转为 HTML 后，使用 PBKDF2 + AES-256-GCM 加密，
 * 输出到 static/data/private-vault.json（仅包含密文，不含任何明文）。
 *
 * 用法：
 *   node scripts/encrypt-private.mjs
 *   node scripts/encrypt-private.mjs --password 你的密码
 *   或设置环境变量 PRIVATE_BLOG_PASSWORD
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT_DIR, '_private_src');
const OUT_FILE = path.join(ROOT_DIR, 'static', 'data', 'private-vault.json');

const ITERATIONS = 100000;

/**
 * 解析 Markdown 文件的 Front Matter 与正文
 */
function parseMarkdownFile(content, filename) {
  const normalized = content.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);

  let meta = {
    slug: filename.replace(/\.md$/i, ''),
    title: filename.replace(/\.md$/i, ''),
    date: '',
    tags: [],
  };
  let body = normalized;

  if (match) {
    const yamlBlock = match[1];
    body = match[2];

    for (const line of yamlBlock.split('\n')) {
      const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1].trim();
      let val = kv[2].trim();

      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }

      if (key === 'title') {
        meta.title = val;
      } else if (key === 'date') {
        meta.date = val.slice(0, 10);
      } else if (key === 'tags') {
        const inner = val.replace(/^\[/, '').replace(/\]$/, '');
        meta.tags = inner
          .split(',')
          .map((t) => t.trim().replace(/^["']|["']$/g, ''))
          .filter(Boolean);
      }
    }
  }

  return {
    ...meta,
    html: markdownToHtml(body),
  };
}

/**
 * HTML 特殊字符转义
 */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 行内 Markdown 语法转换
 */
function renderInline(text) {
  let out = escapeHtml(text);
  // 行内代码
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  // 图片
  out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />');
  // 链接
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  // 粗体
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // 斜体
  out = out.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return out;
}

/**
 * 轻量 Markdown 转 HTML（适配当前博客排版样式）
 */
function markdownToHtml(md) {
  // 去掉 HTML 注释
  const cleaned = md.replace(/<!--[\s\S]*?-->/g, '');
  const lines = cleaned.split('\n');
  const html = [];

  let inCodeBlock = false;
  let codeLang = '';
  let codeLines = [];
  let inList = false;
  let listTag = 'ul';
  let paragraphLines = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      html.push(`<p>${renderInline(paragraphLines.join('<br />'))}</p>`);
      paragraphLines = [];
    }
  };

  const closeList = () => {
    if (inList) {
      html.push(`</${listTag}>`);
      inList = false;
    }
  };

  for (const rawLine of lines) {
    // 代码块开关
    const fenceMatch = rawLine.match(/^```(\w*)\s*$/);
    if (fenceMatch) {
      if (!inCodeBlock) {
        flushParagraph();
        closeList();
        inCodeBlock = true;
        codeLang = fenceMatch[1] || '';
        codeLines = [];
      } else {
        const langClass = codeLang ? ` class="lang ${escapeHtml(codeLang)}"` : '';
        html.push(`<pre${langClass}><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCodeBlock = false;
        codeLang = '';
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(rawLine);
      continue;
    }

    const line = rawLine.trim();

    // 空行
    if (!line) {
      flushParagraph();
      closeList();
      continue;
    }

    // 分割线
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      flushParagraph();
      closeList();
      html.push('<hr />');
      continue;
    }

    // 标题
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      flushParagraph();
      closeList();
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      continue;
    }

    // 引用块
    const quoteMatch = line.match(/^>\s?(.*)$/);
    if (quoteMatch) {
      flushParagraph();
      closeList();
      html.push(`<blockquote><p>${renderInline(quoteMatch[1])}</p></blockquote>`);
      continue;
    }

    // 无序列表
    const ulMatch = line.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      flushParagraph();
      if (!inList || listTag !== 'ul') {
        closeList();
        listTag = 'ul';
        inList = true;
        html.push('<ul>');
      }
      html.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    // 有序列表
    const olMatch = line.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      flushParagraph();
      if (!inList || listTag !== 'ol') {
        closeList();
        listTag = 'ol';
        inList = true;
        html.push('<ol>');
      }
      html.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    closeList();
    paragraphLines.push(line);
  }

  flushParagraph();
  closeList();
  return html.join('\n');
}

/**
 * 获取加密密码（命令行参数 > 环境变量 > 交互输入）
 */
async function resolvePassword() {
  const args = process.argv.slice(2);
  const pwdIdx = args.indexOf('--password');
  if (pwdIdx !== -1 && args[pwdIdx + 1]) {
    return args[pwdIdx + 1];
  }
  if (process.env.PRIVATE_BLOG_PASSWORD) {
    return process.env.PRIVATE_BLOG_PASSWORD;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  const answer = await new Promise((resolve) => {
    rl.question('请输入私密空间加密密码: ', (val) => resolve(val));
  });
  rl.close();
  return answer.trim();
}

async function main() {
  if (!fs.existsSync(SRC_DIR)) {
    fs.mkdirSync(SRC_DIR, { recursive: true });
    console.log(`已创建明文目录: ${SRC_DIR}`);
  }

  const files = fs
    .readdirSync(SRC_DIR)
    .filter((f) => f.toLowerCase().endsWith('.md'))
    .sort()
    .reverse();

  if (files.length === 0) {
    console.log('提示: _private_src/ 目录下暂无 .md 文件，将生成空加密库。');
  }

  const password = await resolvePassword();
  if (!password) {
    console.error('错误: 密码不能为空。');
    process.exit(1);
  }

  const posts = files.map((file) => {
    const raw = fs.readFileSync(path.join(SRC_DIR, file), 'utf8');
    return parseMarkdownFile(raw, file);
  });

  const plaintext = JSON.stringify({ posts });
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.pbkdf2Sync(password, salt, ITERATIONS, 32, 'sha256');

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  // 拼接密文与 16 字节 AuthTag，直接兼容浏览器 Web Crypto API AES-GCM
  const payload = Buffer.concat([encrypted, authTag]);

  const vault = {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    cipher: 'AES-256-GCM',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    payload: payload.toString('base64'),
    count: posts.length,
    updatedAt: new Date().toISOString(),
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(vault, null, 2), 'utf8');
  console.log(`加密完成！共加密 ${posts.length} 篇私密文章 -> ${path.relative(ROOT_DIR, OUT_FILE)}`);
}

main().catch((err) => {
  console.error('加密失败:', err);
  process.exit(1);
});
