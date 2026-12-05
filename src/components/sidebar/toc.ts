import { PAGE_READY, PAGE_BEFORE_REPLACE, getScrollBehavior } from "@utils/page-lifecycle";
import { NAVBAR_HEIGHT } from "@constants/constants";
import { getPageHeadings } from "@utils/headings";
import { escapeHtml } from "@utils/html";


export class TableOfContents extends HTMLElement {
    tocEl: HTMLElement | null = null;
    visibleClass = "visible";
    observer: IntersectionObserver;
    anchorNavTarget: HTMLElement | null = null;
    headingIdxMap = new Map<string, number>();
    headings: HTMLElement[] = [];
    tocEntries: HTMLAnchorElement[] = [];
    active: boolean[] = [];
    activeIndicator: HTMLElement | null = null;
    _retryCount = 0;
    private lifecycle: AbortController | null = null;
    private timers = new Set<number>();
    private panelVersion = 0;
    private initFrame: number | null = null;
    private scrollFrame: number | null = null;
    private queueInit = () => {
        if (this.initFrame !== null) return;
        this.initFrame = requestAnimationFrame(() => {
            this.initFrame = null;
            if (this.isConnected) this.init();
        });
    };
    private scheduleScrollSync = () => {
        if (this.scrollFrame !== null) return;
        this.scrollFrame = requestAnimationFrame(() => {
            this.scrollFrame = null;
            if (!this.isConnected || !this.headings.length) return;
            this.fallback();
            this.toggleActiveHeading();
            this.scrollToActiveHeading();
        });
    };
    private schedule(callback: () => void, delay: number) {
        const id = window.setTimeout(() => { this.timers.delete(id); if (this.isConnected) callback(); }, delay);
        this.timers.add(id);
    }
    _backToTopObserver: MutationObserver | null = null;

    _handleBtnClick = (e: Event) => {
        e.stopPropagation();
        const panel = this.querySelector('.toc-floating-panel');
        const isHidden = panel?.classList.contains('hidden') || panel?.classList.contains('opacity-0');
        this.toggleFloatingPanel(!!isHidden);
    };

    _handleDocClick = (e: Event) => {
        const panel = this.querySelector('.toc-floating-panel');
        if (panel && !panel.classList.contains('hidden') && !panel.contains(e.target as Node)) {
            this.toggleFloatingPanel(false);
        }
    };

    constructor() {
        super();
        this.observer = new IntersectionObserver(this.markVisibleSection);
    };

    markActiveHeading = (idx: number)=> {
        this.active = new Array(this.headings.length).fill(false);
        this.active[idx] = true;
    };

    isInRange(value: number, min: number, max: number) {
        return min < value && value < max;
    };

    fallback = () => {
        if (!this.headings.length) return;

        const threshold = Math.max(120, Number(this.dataset.navbarHeight || NAVBAR_HEIGHT) + 48);
        let activeIdx = -1;
        for (let i = 0; i < this.headings.length; i++) {
            const heading = this.headings[i];
            const rect = heading.getBoundingClientRect();
            if (rect.top <= threshold) {
                activeIdx = i;
            } else {
                break;
            }
        }
        if (activeIdx === -1) {
            activeIdx = 0;
        }
        this.markActiveHeading(activeIdx);
    };

    toggleActiveHeading = () => {
        let min = this.active.length, max = -1;

        for (let i = 0; i < this.active.length; i++) {
            if (this.active[i]) {
                this.tocEntries[i].classList.add(this.visibleClass);
                min = Math.min(min, i);
                max = Math.max(max, i);
            } else {
                this.tocEntries[i].classList.remove(this.visibleClass);
            }
        }

        if (max === -1) {
            this.activeIndicator?.setAttribute("style", `opacity: 0`);
        } else {
            const top = this.tocEntries[min].offsetTop;
            const bottom = this.tocEntries[max].offsetTop + this.tocEntries[max].offsetHeight;
            this.activeIndicator?.setAttribute("style", `top: ${top}px; height: ${bottom - top}px; opacity: 1`);
        }
    };

    scrollToActiveHeading = () => {
        if (this.anchorNavTarget || !this.tocEl) return;
        const activeHeading = this.querySelectorAll<HTMLDivElement>(`.${this.visibleClass}`);
        if (!activeHeading.length) return;

        const topmost = activeHeading[0];
        const bottommost = activeHeading[activeHeading.length - 1];
        const tocHeight = this.tocEl.clientHeight;

        let top: number;
        if (bottommost.getBoundingClientRect().bottom -
            topmost.getBoundingClientRect().top < 0.9 * tocHeight)
            top = topmost.offsetTop - 32;
        else
            top = bottommost.offsetTop - tocHeight * 0.8;

        this.tocEl.scrollTo({
            top,
            left: 0,
            behavior: getScrollBehavior(),
        });
    };

    update = () => {
        requestAnimationFrame(() => {
            this.toggleActiveHeading();
            this.scrollToActiveHeading();
        });
    };

    markVisibleSection = (entries: IntersectionObserverEntry[]) => {
        entries.forEach((entry) => {
            if (entry.isIntersecting && this.anchorNavTarget == entry.target)
                this.anchorNavTarget = null;
        });

        this.fallback();
        this.update();
    };

    handleAnchorClick = (event: Event) => {
        const anchor = event
            .composedPath()
            .find((element) => element instanceof HTMLAnchorElement);

        if (anchor) {
            const id = decodeURIComponent(anchor.hash?.substring(1));
            const targetElement = document.getElementById(id);
            if (targetElement) {
                targetElement.style.scrollMarginTop = `${Number(this.dataset.navbarHeight || NAVBAR_HEIGHT) + 16}px`;
            }
            const idx = this.headingIdxMap.get(id);
            if (idx !== undefined) {
                this.anchorNavTarget = this.headings[idx];
                this.markActiveHeading(idx);
                this.toggleActiveHeading();
                this.schedule(() => { this.anchorNavTarget = null; }, 500);
            } else {
                this.anchorNavTarget = null;
            }
            // If floating, close the panel after click
            if (this.dataset.isFloating === "true") {
                // Let the native fragment navigation run before making its link inert.
                this.schedule(() => this.toggleFloatingPanel(false), 0);
            }
        }
    };

    isPostPage() {
        return window.location.pathname.includes('/posts/') ||
               document.querySelector('.custom-md, .markdown-content') !== null;
    }

    updateFloatingPosition = () => {
        if (this.dataset.isFloating !== "true") return;
        const container = this.querySelector('.toc-floating-container') as HTMLElement;
        const backToTopBtn = document.getElementById('back-to-top-btn');
        if (!container || !backToTopBtn) return;

        if (backToTopBtn.classList.contains('hide')) {
            container.classList.remove('move-up');
        } else {
            container.classList.add('move-up');
        }
    }

    toggleFloatingPanel(show: boolean) {
        const version = ++this.panelVersion;
        const panel = this.querySelector<HTMLElement>('.toc-floating-panel');
        if (!panel) return;
        panel.inert = !show;
        panel.setAttribute('aria-hidden', String(!show));
        this.querySelector('.toc-floating-btn')?.setAttribute('aria-expanded', String(show));
        if (show) {
            panel.classList.remove('hidden');
            requestAnimationFrame(() => {
                if (version !== this.panelVersion || !this.isConnected) return;
                panel.classList.remove('opacity-0', 'translate-y-4', 'pointer-events-none');
            });
        } else {
            panel.classList.add('opacity-0', 'translate-y-4', 'pointer-events-none');
            this.schedule(() => {
                if (panel.classList.contains('opacity-0')) panel.classList.add('hidden');
            }, 300);
        }
    }

    regenerateTOC() {
        const isFloating = this.dataset.isFloating === "true";
        const tocWrapper = isFloating
            ? this.querySelector('.toc-floating-container') as HTMLElement
            : this.closest('widget-layout') as HTMLElement;

        if (!tocWrapper) return false;

        const headings = getPageHeadings();
        if (headings.length === 0 && this.isPostPage() && this._retryCount < 3) {
            this._retryCount++;
            this.schedule(() => this.init(), 120);
            return false;
        }
        this._retryCount = 0;

        if (headings.length === 0) {
            tocWrapper.inert = true;
            tocWrapper.setAttribute('aria-hidden', 'true');
            this.querySelector('.toc-inner-content')?.replaceChildren();
            tocWrapper.classList.add('toc-hide');
            return true;
        }

        tocWrapper.inert = false;
        tocWrapper.removeAttribute('aria-hidden');

        tocWrapper.classList.remove('toc-hide');

        const minDepth = Math.min(...headings.map(h => h.depth));
        const maxLevel = parseInt(this.dataset.depth || '3');
        let heading1Count = 1;
        const tocHTML = headings
            .filter(heading => heading.depth < minDepth + maxLevel)
            .map(heading => {
                const depthClass = heading.depth === minDepth ? '' :
                    heading.depth === minDepth + 1 ? 'ml-4' : 'ml-8';
                const badgeContent = heading.depth === minDepth ? (heading1Count++) :
                    heading.depth === minDepth + 1 ? '<div class="transition w-2 h-2 rounded-[0.1875rem] bg-(--toc-badge-bg)"></div>' :
                    '<div class="transition w-1.5 h-1.5 rounded-xs bg-black/5 dark:bg-white/10"></div>';
                return `<a href="#${encodeURIComponent(heading.slug)}" class="px-2 flex gap-2 relative transition w-full min-h-9 rounded-xl hover:bg-(--toc-btn-hover) active:bg-(--toc-btn-active) py-2">
                    <div class="transition w-5 h-5 shrink-0 rounded-lg text-xs flex items-center justify-center font-bold ${depthClass} ${heading.depth === minDepth ? 'bg-(--toc-badge-bg) text-(--btn-content)' : ''}">
                        ${badgeContent}
                    </div>
                    <div class="transition text-sm ${heading.depth <= minDepth + 1 ? 'text-50' : 'text-30'}">${escapeHtml(heading.text)}</div>
                </a>`;
            }).join('');

        const innerContent = this.querySelector('.toc-inner-content');
        if (innerContent) {
            innerContent.innerHTML = tocHTML + '<div class="active-indicator -z-10 absolute left-0 right-0 rounded-xl transition-all pointer-events-none bg-(--toc-btn-hover)" style="opacity: 0"></div>';
        }
        return true;
    }

    init() {
        this.observer.disconnect();
        this.headingIdxMap.clear();
        this.headings = [];
        this.active = [];

        if (!this.regenerateTOC()) return;

        this.tocEl = this.closest<HTMLElement>('.toc-scroll-container') || this.querySelector<HTMLElement>('.toc-floating-panel');

        this.activeIndicator = this.querySelector(".active-indicator");

        if (this.dataset.isFloating === "true") {
            const btn = this.querySelector('.toc-floating-btn');
            btn?.removeEventListener('click', this._handleBtnClick);
            btn?.addEventListener('click', this._handleBtnClick);

            document.removeEventListener('click', this._handleDocClick);
            document.addEventListener('click', this._handleDocClick);

            // 监听 backToTop 按钮的状态
            const backToTopBtn = document.getElementById('back-to-top-btn');
            if (backToTopBtn) {
                this._backToTopObserver?.disconnect();
                this._backToTopObserver = new MutationObserver((mutations) => {
                    mutations.forEach((mutation) => {
                        if (mutation.type === 'attributes' && mutation.attributeName === 'class') {
                            this.updateFloatingPosition();
                        }
                    });
                });
                this._backToTopObserver.observe(backToTopBtn, { attributes: true });
                this.updateFloatingPosition(); // 初始状态检查
            }
        }

        const allEntries = Array.from(this.querySelectorAll<HTMLAnchorElement>("a[href^='#']"));
        const validHeadings: HTMLElement[] = [];
        const validEntries: HTMLAnchorElement[] = [];

        for (let i = 0; i < allEntries.length; i++) {
            const entry = allEntries[i];
            const id = decodeURIComponent(entry.hash?.substring(1));
            const heading = document.getElementById(id);
            if (heading instanceof HTMLElement) {
                validHeadings.push(heading);
                validEntries.push(entry);
                this.headingIdxMap.set(id, validEntries.length - 1);
            }
        }

        this.headings = validHeadings;
        this.tocEntries = validEntries;
        this.active = new Array(this.tocEntries.length).fill(false);

        if (this.tocEntries.length === 0) return;

        this.headings.forEach((heading) => this.observer.observe(heading));
        this.fallback();
        this.update();
    };

    connectedCallback() {
        this.lifecycle?.abort();
        this.lifecycle = new AbortController();
        const { signal } = this.lifecycle;
        this.addEventListener('click', this.handleAnchorClick, { capture: true, signal });
        window.addEventListener('scroll', this.scheduleScrollSync, { passive: true, signal });
        window.addEventListener('resize', this.scheduleScrollSync, { passive: true, signal });
        document.addEventListener(PAGE_READY, this.queueInit, { signal });
        document.addEventListener(PAGE_BEFORE_REPLACE, () => {
            if (this.scrollFrame !== null) { cancelAnimationFrame(this.scrollFrame); this.scrollFrame = null; }
            this.observer.disconnect();
            this.toggleFloatingPanel(false);
        }, { signal });
        window.addEventListener('content-decrypted', this.queueInit, { signal });
        document.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            const panel = this.querySelector<HTMLElement>('.toc-floating-panel');
            if (panel && !panel.classList.contains('hidden') && !panel.classList.contains('opacity-0')) {
                this.toggleFloatingPanel(false);
                this.querySelector<HTMLButtonElement>('.toc-floating-btn')?.focus();
            }
        }, { signal });
        const root = document.documentElement;
        const inTransition = Boolean(
            root?.hasAttribute?.('data-astro-transition') ||
            root?.hasAttribute?.('data-voyage-entry-transition') ||
            root?.hasAttribute?.('data-voyage-home-transition')
        );
        if (!inTransition) {
            this.queueInit();
        }
    };

    disconnectedCallback() {
        this.lifecycle?.abort();
        if (this.initFrame !== null) cancelAnimationFrame(this.initFrame);
        this.initFrame = null;
        if (this.scrollFrame !== null) cancelAnimationFrame(this.scrollFrame);
        this.scrollFrame = null;
        this.timers.forEach(id => clearTimeout(id));
        this.timers.clear();
        this.headings.forEach((heading) => this.observer.unobserve(heading));
        this.observer.disconnect();
        this._backToTopObserver?.disconnect();
        this.tocEl?.removeEventListener("click", this.handleAnchorClick);
        
        const btn = this.querySelector('.toc-floating-btn');
        btn?.removeEventListener('click', this._handleBtnClick);
        document.removeEventListener('click', this._handleDocClick);
    };
}

if (!customElements.get("table-of-contents")) {
    customElements.define("table-of-contents", TableOfContents);
}
