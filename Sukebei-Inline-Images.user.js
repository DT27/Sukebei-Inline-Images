// ==UserScript==
// @name        Sukebei Inline Images (Universal)
// @namespace   https://github.com/DT27/Sukebei-Inline-Images
// @match       https://sukebei.nyaa.si/view/*
// @grant       GM_xmlhttpRequest
// @connect     *
// @version     2026-12-17_15:04:14
// @author      gemini
// @description Inline real images from ImageTwist & generic FileViewer image hosts inside #torrent-description
// @license     MIT
// ==/UserScript==

(() => {
    'use strict';

    // 排除明显不是图床预览页的域名
    const EXCLUDE_HOSTS = /^(www\.)?(sukebei\.nyaa\.si|javcall\.com|imgblaze\.net|nyaa\.si)$/i;

    // 通用原图节点选择器（按优先级尝试）
    const SELECTORS = [
        { selector: '#it-viewer-image-link', attr: 'href' },
        { selector: '.it-viewer-stage img', attr: 'src' },
        { selector: '.fileviewer-file img', attr: 'src' }
    ];

    // 判断是否为需要尝试解析的链接
    const shouldInspect = (url) => {
        try {
            const u = new URL(url);
            if (!/^https?:$/i.test(u.protocol)) return false;
            if (EXCLUDE_HOSTS.test(u.hostname)) return false;

            // 1. ImageTwist 专有规则
            if (/(^|\.)imagetwist\.com$/i.test(u.hostname)) return true;

            // 2. 通用图床预览页特征：路径以常见图片后缀结尾
            //    覆盖 /upload/en/xxx.jpg、/x/xxx.jpg 以及其他同类换皮域名
            if (/\.(jpe?g|png|webp|gif)(\?.*)?$/i.test(u.pathname)) return true;

            return false;
        } catch {
            return false;
        }
    };

    // 异步获取真实图片地址
    const getDirectImageUrl = (pageUrl) => {
        return new Promise((resolve) => {
            GM_xmlhttpRequest({
                method: 'GET',
                url: pageUrl,
                timeout: 10000,
                onload: (res) => {
                    if (res.status !== 200) return resolve(null);

                    // 如果链接本身直接返回图片，直接使用原链接
                    const contentType = (res.responseHeaders.match(/^content-type:\s*([^;\r\n]+)/im) || [])[1] || '';
                    if (/^image\//i.test(contentType)) {
                        return resolve(pageUrl);
                    }

                    // 否则按 HTML 解析目标节点
                    const doc = new DOMParser().parseFromString(res.responseText, 'text/html');
                    for (const { selector, attr } of SELECTORS) {
                        const el = doc.querySelector(selector);
                        if (!el) continue;
                        const val = el.getAttribute(attr);
                        if (val) {
                            try {
                                return resolve(new URL(val, pageUrl).href);
                            } catch {
                                return resolve(val);
                            }
                        }
                    }

                    resolve(null);
                },
                onerror: () => resolve(null),
                ontimeout: () => resolve(null)
            });
        });
    };

    let tick = setInterval(async () => {
        const desc = document.querySelector('#torrent-description');
        if (!desc || 0 === desc.querySelectorAll('p').length) {
            return;
        }

        clearInterval(tick);

        const seen = new Set();
        const links = Array.from(desc.querySelectorAll('a'));

        for (const el of links) {
            const url = el.getAttribute('href');
            if (!url || seen.has(url) || !shouldInspect(url)) {
                continue;
            }

            seen.add(url);

            const status = document.createElement('span');
            status.textContent = ' [加载原图中...]';
            status.style.color = '#888';
            status.style.fontSize = '12px';
            el.insertAdjacentElement('afterend', status);

            const directUrl = await getDirectImageUrl(url);

            if (directUrl) {
                const wrapper = document.createElement('div');
                wrapper.style.margin = '10px 0';

                const imgLink = document.createElement('a');
                imgLink.href = directUrl;
                imgLink.target = '_blank';
                imgLink.rel = 'noopener noreferrer';

                const img = document.createElement('img');
                img.src = directUrl;
                img.referrerPolicy = 'no-referrer';
                img.loading = 'lazy';
                img.style.maxWidth = '100%';
                img.style.height = 'auto';
                img.style.display = 'block';
                img.style.borderRadius = '4px';

                img.onerror = () => {
                    status.textContent = ' [原图加载失败，请点击链接查看]';
                    status.style.color = '#d9534f';
                    wrapper.remove();
                };

                imgLink.appendChild(img);
                wrapper.appendChild(imgLink);

                status.remove();
                el.insertAdjacentElement('afterend', wrapper);
            } else {
                // 通用规则未解析到图片节点时静默移除提示
                status.remove();
            }
        }
    }, 100);
})();
