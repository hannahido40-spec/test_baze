const supportsNativeSmoothScroll = 'scrollBehavior' in document.documentElement.style;
const scrollControllers = new Map();
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let prefersReducedMotionCurrent = prefersReducedMotion.matches;

if (typeof prefersReducedMotion.addEventListener === 'function') {
    prefersReducedMotion.addEventListener('change', event => {
        prefersReducedMotionCurrent = event.matches;
        scrollControllers.forEach(controller => controller.update());
    });
} else if (typeof prefersReducedMotion.addListener === 'function') {
    prefersReducedMotion.addListener(event => {
        prefersReducedMotionCurrent = event.matches;
        scrollControllers.forEach(controller => controller.update());
    });
}

function initScrollWrappers() {
    const wrappers = document.querySelectorAll('[data-scroll-container]');

    wrappers.forEach(wrapper => {
        const targetId = wrapper.dataset.scrollContainer;
        const target = document.getElementById(targetId);
        if (!target) {
            return;
        }

        const prevButton = wrapper.querySelector('[data-scroll-action="prev"]');
        const nextButton = wrapper.querySelector('[data-scroll-action="next"]');

        const updateButtons = () => {
            const maxScroll = Math.max(0, target.scrollWidth - target.clientWidth);
            const tolerance = 4;

            if (prevButton) {
                prevButton.disabled = target.scrollLeft <= tolerance;
            }
            if (nextButton) {
                nextButton.disabled = target.scrollLeft >= maxScroll - tolerance;
            }

            wrapper.classList.toggle('is-scrollable', maxScroll > tolerance);
            wrapper.classList.toggle('is-start', target.scrollLeft <= tolerance);
            wrapper.classList.toggle('is-end', target.scrollLeft >= maxScroll - tolerance);
        };

        const scrollAmount = () => {
            const dataValue = Number(wrapper.dataset.scrollAmount);
            if (Number.isFinite(dataValue) && dataValue > 0) {
                return dataValue;
            }
            return target.clientWidth * 0.7;
        };

        const maxScrollableDistance = () => Math.max(0, target.scrollWidth - target.clientWidth);
        const clampScroll = value => Math.min(maxScrollableDistance(), Math.max(0, value));

        let animationFrame = null;
        let animationOrigin = 0;
        let animationDistance = 0;

        const stopMomentum = () => {
            if (animationFrame !== null) {
                window.cancelAnimationFrame(animationFrame);
                animationFrame = null;
            }
        };

        const animateTo = destination => {
            const clamped = clampScroll(destination);
            const delta = clamped - target.scrollLeft;

            stopMomentum();

            if (prefersReducedMotionCurrent || Math.abs(delta) < 1) {
                target.scrollLeft = clamped;
                return;
            }

            if (supportsNativeSmoothScroll) {
                target.scrollTo({ left: clamped, behavior: 'smooth' });
                return;
            }

            animationOrigin = target.scrollLeft;
            animationDistance = delta;

            const distanceFactor = Math.min(1, Math.abs(delta) / Math.max(scrollAmount(), 1));
            const duration = 320 + distanceFactor * 280;
            const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
            let startTimestamp = null;

            const step = timestamp => {
                if (startTimestamp === null) {
                    startTimestamp = timestamp;
                }
                const progress = Math.min((timestamp - startTimestamp) / duration, 1);
                const easedProgress = easeOutCubic(progress);
                target.scrollLeft = animationOrigin + animationDistance * easedProgress;
                if (progress < 1) {
                    animationFrame = window.requestAnimationFrame(step);
                } else {
                    stopMomentum();
                }
            };

            animationFrame = window.requestAnimationFrame(step);
        };

        target.addEventListener('scroll', () => window.requestAnimationFrame(updateButtons));
        window.addEventListener('resize', updateButtons, { passive: true });
        target.addEventListener('pointerdown', stopMomentum, { passive: true });
        target.addEventListener('touchstart', stopMomentum, { passive: true });
        target.addEventListener('wheel', stopMomentum, { passive: true });

        updateButtons();

        scrollControllers.set(targetId, {
            element: target,
            wrapper,
            stop: stopMomentum,
            update: updateButtons,
            reset: () => {
                stopMomentum();
                target.scrollLeft = 0;
                updateButtons();
            },
            animate: animateTo
        });
    });
}

function refreshScrollWrapper(targetId, { reset = false } = {}) {
    const controller = scrollControllers.get(targetId);
    if (!controller) {
        return;
    }
    controller.stop();
    if (reset) {
        controller.element.scrollLeft = 0;
    } else {
        const maxScroll = Math.max(0, controller.element.scrollWidth - controller.element.clientWidth);
        controller.element.scrollLeft = Math.min(controller.element.scrollLeft, maxScroll);
    }
    controller.update();
}

function initServicesAutoScroll() {
    const scroller = document.getElementById('servicesScroller');
    const cards = scroller ? Array.from(scroller.querySelectorAll('.services-card')) : [];
    if (!scroller || cards.length < 2) {
        return;
    }

    const AUTOPLAY_DELAY = 2000;
    const SCROLL_DURATION = 650;

    let index = 0;
    let autoplayTimer = null;
    let resumeTimer = null;
    let paused = false;
    let cancelTween = null;
    let rafUpdate = null;
    let isVisible = true;
    let programmatic = false;

    const prevButton = document.getElementById('servicesPrev');
    const nextButton = document.getElementById('servicesNext');

    const targetLeftFor = card => card.offsetLeft - (scroller.clientWidth - card.clientWidth) / 2;

    const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const updateVisuals = () => {
        if (rafUpdate) {
            window.cancelAnimationFrame(rafUpdate);
        }
        rafUpdate = window.requestAnimationFrame(() => {
            const midpoint = scroller.scrollLeft + scroller.clientWidth / 2;
            let closestIndex = 0;
            let closestDistance = Number.POSITIVE_INFINITY;
            cards.forEach((card, i) => {
                const center = card.offsetLeft + card.offsetWidth / 2;
                const distance = Math.abs(midpoint - center);
                if (distance < closestDistance) {
                    closestDistance = distance;
                    closestIndex = i;
                }
                const ratio = Math.min(distance / (scroller.clientWidth * 0.5), 1);
                card.style.setProperty('--services-focus', ratio.toFixed(4));
            });
            cards.forEach((card, i) => card.classList.toggle('is-active', i === closestIndex));
            rafUpdate = null;
        });
    };

    const tweenScrollTo = (left, duration = SCROLL_DURATION) => {
        if (cancelTween) {
            cancelTween();
            cancelTween = null;
        }
        const start = scroller.scrollLeft;
        const delta = left - start;
        if (Math.abs(delta) < 0.5) {
            scroller.scrollLeft = left;
            updateVisuals();
            return Promise.resolve();
        }

        const previousSnap = scroller.style.scrollSnapType;
        scroller.style.scrollSnapType = 'none';
        programmatic = true;

        let startTime = null;
        let rafId = null;
        let stopped = false;

        const frame = timestamp => {
            if (stopped) {
                return;
            }
            if (startTime === null) {
                startTime = timestamp;
            }
            const progress = Math.min(1, (timestamp - startTime) / duration);
            const eased = easeInOutCubic(progress);
            scroller.scrollLeft = start + delta * eased;
            updateVisuals();
            if (progress < 1) {
                rafId = window.requestAnimationFrame(frame);
            } else {
                scroller.style.scrollSnapType = previousSnap || 'x mandatory';
                programmatic = false;
            }
        };

        rafId = window.requestAnimationFrame(frame);

        cancelTween = () => {
            stopped = true;
            if (rafId) {
                window.cancelAnimationFrame(rafId);
            }
            scroller.style.scrollSnapType = previousSnap || 'x mandatory';
            cancelTween = null;
        };

        return new Promise(resolve => {
            const check = () => {
                if (stopped) {
                    return resolve();
                }
                if (Math.abs(scroller.scrollLeft - left) < 0.75) {
                    resolve();
                } else {
                    window.requestAnimationFrame(check);
                }
            };
            window.requestAnimationFrame(check);
        });
    };

    const clearAutoplay = () => {
        window.clearTimeout(autoplayTimer);
        autoplayTimer = null;
    };

    const scheduleAutoplay = () => {
        if (paused || !isVisible) {
            return;
        }
        clearAutoplay();
        autoplayTimer = window.setTimeout(step, AUTOPLAY_DELAY);
    };

    const pauseAndResume = () => {
        paused = true;
        clearAutoplay();
        window.clearTimeout(resumeTimer);
        if (cancelTween) {
            cancelTween();
        }
        resumeTimer = window.setTimeout(() => {
            if (prefersReducedMotionCurrent || !isVisible) {
                return;
            }
            paused = false;
            scheduleAutoplay();
        }, AUTOPLAY_DELAY);
    };

    const step = async () => {
        if (paused || !isVisible) {
            return;
        }
        index = (index + 1) % cards.length;
        await tweenScrollTo(targetLeftFor(cards[index]));
        if (!paused) {
            scheduleAutoplay();
        }
    };

    scroller.addEventListener('scroll', () => { updateVisuals(); if (!programmatic) { pauseAndResume(); } }, { passive: true });

    const handleInteraction = event => {
        if (event.type === 'keydown' && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
            return;
        }
        pauseAndResume();
    };

    ['pointerdown', 'touchstart', 'wheel', 'keydown'].forEach(eventName => {
        scroller.addEventListener(eventName, handleInteraction, { passive: true });
    });

    const observerSupported = typeof IntersectionObserver === 'function';
    if (observerSupported) {
        const observer = new IntersectionObserver(entries => {
            isVisible = entries[0].isIntersecting;
            if (isVisible) {
                paused = false;
                updateVisuals();
                scheduleAutoplay();
            } else {
                clearAutoplay();
            }
        }, { threshold: 0.1 });
        observer.observe(scroller);
    }

    prevButton?.addEventListener('click', () => {
        pauseAndResume();
        index = (index - 1 + cards.length) % cards.length;
        tweenScrollTo(targetLeftFor(cards[index]));
    });

    nextButton?.addEventListener('click', () => {
        pauseAndResume();
        index = (index + 1) % cards.length;
        tweenScrollTo(targetLeftFor(cards[index]));
    });

    window.addEventListener('resize', () => {
        scroller.scrollLeft = targetLeftFor(cards[index]);
        updateVisuals();
    }, { passive: true });

    
    scroller.scrollLeft = targetLeftFor(cards[index]);
    updateVisuals();
    paused = false;
    scheduleAutoplay();
}

function initCarousel() {
    const slides = Array.from(document.querySelectorAll('.carousel-slide'));
    const indicators = Array.from(document.querySelectorAll('.indicator'));
    if (!slides.length || slides.length !== indicators.length) {
        return;
    }

    let current = 0;
    let intervalId;

    const goToSlide = index => {
        slides[current].classList.remove('active');
        indicators[current].classList.remove('active');

        current = (index + slides.length) % slides.length;

        slides[current].classList.add('active');
        indicators[current].classList.add('active');
    };

    const nextSlide = () => goToSlide(current + 1);

    const startAutoPlay = () => {
        intervalId = window.setInterval(nextSlide, 5000);
    };

    const stopAutoPlay = () => {
        window.clearInterval(intervalId);
    };

    indicators.forEach((indicator, index) => {
        indicator.addEventListener('click', () => {
            stopAutoPlay();
            goToSlide(index);
            startAutoPlay();
        });
    });

    const carousel = document.querySelector('.hero-carousel');
    if (carousel) {
        carousel.addEventListener('mouseenter', stopAutoPlay);
        carousel.addEventListener('mouseleave', startAutoPlay);
    }

    startAutoPlay();
}

function initRepairFlow() {
    const catalogue = document.querySelector('.catalogue');
    if (!catalogue) {
        return;
    }

    const flowLevels = ['device', 'brand', 'model', 'repair', 'summary'];
    const levelRows = new Map();
    const galleries = new Map();

    flowLevels.forEach(level => {
        const row = catalogue.querySelector(`[data-flow-level="${level}"]`);
        if (!row) {
            return;
        }
        levelRows.set(level, row);
        const gallery = row.querySelector('.scroll-gallery');
        if (gallery && gallery.id) {
            galleries.set(level, gallery);
        }
        if (!row.hasAttribute('aria-hidden')) {
            row.setAttribute('aria-hidden', level === 'device' ? 'false' : 'true');
        }
        if (level !== 'device') {
            row.classList.add('is-collapsed');
            row.classList.remove('is-active');
        } else {
            row.classList.add('is-active');
        }
    });

    const summaryFields = {};
    const summaryItems = {};
    const summaryMedia = catalogue.querySelector('.summary-media');
    if (summaryMedia) {
        const mediaImg = summaryMedia.querySelector('img');
        if (!mediaImg || !mediaImg.getAttribute('src')) {
            summaryMedia.dataset.mediaState = 'inactive';
        } else {
            summaryMedia.dataset.mediaState = 'active';
        }
    }
    catalogue.querySelectorAll('[data-summary-field]').forEach(field => {
        summaryFields[field.dataset.summaryField] = field;
    });
    catalogue.querySelectorAll('[data-summary-item]').forEach(item => {
        summaryItems[item.dataset.summaryItem] = item;
    });

    const selectionState = {
        device: null,
        brand: null,
        model: null,
        repair: null
    };

    const brandOptions = {
        smartphone: [
            { id: 'apple', label: 'Apple', icon: 'ðŸŽ' },
            { id: 'samsung', label: 'Samsung', icon: 'ðŸ”µ' },
            { id: 'google', label: 'Google Pixel', icon: 'ðŸ“·' },
            { id: 'xiaomi', label: 'Xiaomi', icon: 'âœ¨' }
        ],
        tablette: [
            { id: 'apple-ipad', label: 'Apple iPad', icon: 'ðŸ“˜' },
            { id: 'samsung-tab', label: 'Galaxy Tab', icon: 'ðŸ“—' },
            { id: 'microsoft-surface', label: 'Microsoft Surface', icon: 'ðŸ’¼' },
            { id: 'lenovo-tab', label: 'Lenovo Tab', icon: 'ðŸ§­' }
        ],
        console: [
            { id: 'playstation', label: 'PlayStation', icon: 'ðŸŽ®' },
            { id: 'xbox', label: 'Xbox', icon: 'â˜„ï¸' },
            { id: 'nintendo', label: 'Nintendo', icon: 'ðŸ„' },
            { id: 'steamdeck', label: 'Steam Deck', icon: 'ðŸ”¥' }
        ],
        laptop: [
            { id: 'macbook', label: 'Apple MacBook', icon: 'ðŸ’»' },
            { id: 'dell-xps', label: 'Dell XPS', icon: 'ðŸ§Š' },
            { id: 'hp-spectre', label: 'HP Spectre', icon: 'ðŸŒ™' },
            { id: 'thinkpad', label: 'Lenovo ThinkPad', icon: 'ðŸŸ¥' }
        ],
        microsoudure: [
            { id: 'logic-board-phone', label: 'Carte smartphone', icon: 'ðŸ”§' },
            { id: 'logic-board-console', label: 'Carte console', icon: 'ðŸ•¹ï¸' },
            { id: 'logic-board-tablette', label: 'Carte tablette', icon: 'ðŸ“' },
            { id: 'logic-board-laptop', label: 'Carte PC portable', icon: 'ðŸ’¾' }
        ],
        special: [
            { id: 'drone', label: 'Drones', icon: 'ðŸ›¸' },
            { id: 'wearable', label: 'Montres connectÃ©es', icon: 'âŒš' },
            { id: 'audio-pro', label: 'Audio pro', icon: 'ðŸŽ§' },
            { id: 'vr-headset', label: 'Casques VR', icon: 'ðŸŒ€' }
        ],
        default: [
            { id: 'generic', label: 'Gamme principale', icon: 'â­' },
            { id: 'premium', label: 'SÃ©rie premium', icon: 'ðŸ’ ' },
            { id: 'pro-line', label: 'Ligne pro', icon: 'ðŸ› ï¸' },
            { id: 'special-edition', label: 'Edition spÃ©ciale', icon: 'ðŸŽ' }
        ]
    };

    const modelOptions = {
        apple: [
            { id: 'iphone-15-pro', label: 'iPhone 15 Pro', icon: 'ðŸ“±' },
            { id: 'iphone-14', label: 'iPhone 14', icon: 'ðŸ“±' },
            { id: 'iphone-se', label: 'iPhone SE', icon: 'ðŸ“±' },
            { id: 'iphone-13-mini', label: 'iPhone 13 mini', icon: 'ðŸ“±' }
        ],
        samsung: [
            { id: 'galaxy-s24', label: 'Galaxy S24', icon: 'ðŸ“±' },
            { id: 'galaxy-s23', label: 'Galaxy S23', icon: 'ðŸ“±' },
            { id: 'galaxy-a54', label: 'Galaxy A54', icon: 'ðŸ“±' },
            { id: 'galaxy-fold', label: 'Galaxy Z Fold', icon: 'ðŸ“–' }
        ],
        google: [
            { id: 'pixel-8-pro', label: 'Pixel 8 Pro', icon: 'ðŸ“¸' },
            { id: 'pixel-7', label: 'Pixel 7', icon: 'ðŸ“¸' },
            { id: 'pixel-6a', label: 'Pixel 6a', icon: 'ðŸ“¸' },
            { id: 'pixel-fold', label: 'Pixel Fold', icon: 'ðŸ“–' }
        ],
        xiaomi: [
            { id: 'xiaomi-13', label: 'Xiaomi 13', icon: 'ðŸ”¶' },
            { id: 'xiaomi-13-lite', label: 'Xiaomi 13 Lite', icon: 'ðŸ”¶' },
            { id: 'redmi-note-12', label: 'Redmi Note 12', icon: 'ðŸ”·' },
            { id: 'poco-f5', label: 'Poco F5', icon: 'âš¡' }
        ],
        'apple-ipad': [
            { id: 'ipad-pro', label: 'iPad Pro 12â€³', icon: 'ðŸ“±' },
            { id: 'ipad-air', label: 'iPad Air', icon: 'ðŸ“±' },
            { id: 'ipad-mini', label: 'iPad mini', icon: 'ðŸ“±' },
            { id: 'ipad-10', label: 'iPad 10e gÃ©nÃ©ration', icon: 'ðŸ“±' }
        ],
        'samsung-tab': [
            { id: 'tab-s9', label: 'Galaxy Tab S9', icon: 'ðŸ“—' },
            { id: 'tab-s8', label: 'Galaxy Tab S8', icon: 'ðŸ“—' },
            { id: 'tab-a8', label: 'Galaxy Tab A8', icon: 'ðŸ“—' },
            { id: 'tab-active', label: 'Galaxy Tab Active', icon: 'ðŸ›¡ï¸' }
        ],
        'microsoft-surface': [
            { id: 'surface-pro-9', label: 'Surface Pro 9', icon: 'ðŸ’¼' },
            { id: 'surface-go-3', label: 'Surface Go 3', icon: 'ðŸ’¼' },
            { id: 'surface-laptop-5', label: 'Surface Laptop 5', icon: 'ðŸ’¼' },
            { id: 'surface-book-3', label: 'Surface Book 3', icon: 'ðŸ’¼' }
        ],
        'lenovo-tab': [
            { id: 'lenovo-tab-p11', label: 'Lenovo Tab P11', icon: 'ðŸ§­' },
            { id: 'lenovo-tab-m10', label: 'Lenovo Tab M10', icon: 'ðŸ§­' },
            { id: 'yoga-smart-tab', label: 'Yoga Smart Tab', icon: 'ðŸ§­' },
            { id: 'legion-tab', label: 'Legion Tab', icon: 'ðŸ§­' }
        ],
        playstation: [
            { id: 'ps5', label: 'PlayStation 5', icon: 'ðŸŽ®' },
            { id: 'ps4-pro', label: 'PlayStation 4 Pro', icon: 'ðŸŽ®' },
            { id: 'ps5-dualsense', label: 'DualSense', icon: 'ðŸŽ®' },
            { id: 'psvr2', label: 'PS VR2', icon: 'ðŸ•¶ï¸' }
        ],
        xbox: [
            { id: 'xbox-series-x', label: 'Xbox Series X', icon: 'â˜„ï¸' },
            { id: 'xbox-series-s', label: 'Xbox Series S', icon: 'â˜„ï¸' },
            { id: 'xbox-one-x', label: 'Xbox One X', icon: 'â˜„ï¸' },
            { id: 'xbox-elite', label: 'Manette Elite', icon: 'ðŸ•¹ï¸' }
        ],
        nintendo: [
            { id: 'switch-oled', label: 'Switch OLED', icon: 'ðŸ„' },
            { id: 'switch-lite', label: 'Switch Lite', icon: 'ðŸ„' },
            { id: 'switch-classic', label: 'Switch', icon: 'ðŸ„' },
            { id: 'joy-con', label: 'Joy-Con', icon: 'ðŸŽ®' }
        ],
        steamdeck: [
            { id: 'steam-deck-512', label: 'Steam Deck 512 Go', icon: 'ðŸ”¥' },
            { id: 'steam-deck-lcd', label: 'Steam Deck LCD', icon: 'ðŸ”¥' },
            { id: 'steam-deck-oled', label: 'Steam Deck OLED', icon: 'ðŸ”¥' },
            { id: 'steam-controller', label: 'Steam Controller', icon: 'ðŸ•¹ï¸' }
        ],
        macbook: [
            { id: 'macbook-air-m2', label: 'MacBook Air M2', icon: 'ðŸ’»' },
            { id: 'macbook-pro-14', label: 'MacBook Pro 14â€³', icon: 'ðŸ’»' },
            { id: 'macbook-pro-16', label: 'MacBook Pro 16â€³', icon: 'ðŸ’»' },
            { id: 'macbook-air-m1', label: 'MacBook Air M1', icon: 'ðŸ’»' }
        ],
        'dell-xps': [
            { id: 'xps-13', label: 'Dell XPS 13', icon: 'ðŸ§Š' },
            { id: 'xps-15', label: 'Dell XPS 15', icon: 'ðŸ§Š' },
            { id: 'xps-17', label: 'Dell XPS 17', icon: 'ðŸ§Š' },
            { id: 'xps-13-plus', label: 'Dell XPS 13 Plus', icon: 'ðŸ§Š' }
        ],
        'hp-spectre': [
            { id: 'spectre-x360', label: 'Spectre x360', icon: 'ðŸŒ™' },
            { id: 'spectre-14', label: 'Spectre 14', icon: 'ðŸŒ™' },
            { id: 'envy-x360', label: 'Envy x360', icon: 'ðŸŒ™' },
            { id: 'omen-16', label: 'OMEN 16', icon: 'ðŸŒ™' }
        ],
        thinkpad: [
            { id: 'thinkpad-x1', label: 'ThinkPad X1', icon: 'ðŸŸ¥' },
            { id: 'thinkpad-t14', label: 'ThinkPad T14', icon: 'ðŸŸ¥' },
            { id: 'thinkpad-x13', label: 'ThinkPad X13', icon: 'ðŸŸ¥' },
            { id: 'thinkpad-p1', label: 'ThinkPad P1', icon: 'ðŸŸ¥' }
        ],
        default: [
            { id: 'modele-standard', label: 'ModÃ¨le standard', icon: 'ðŸ“¦' },
            { id: 'modele-premium', label: 'ModÃ¨le premium', icon: 'ðŸ’ ' },
            { id: 'modele-pro', label: 'ModÃ¨le pro', icon: 'ðŸ› ï¸' },
            { id: 'modele-collector', label: 'Edition collector', icon: 'ðŸ…' }
        ]
    };

    const repairOptions = {
        smartphone: [
            { id: 'screen-smartphone', label: 'Ã‰cran et tactile', icon: 'ðŸ› ï¸' },
            { id: 'battery-smartphone', label: 'Batterie', icon: 'ðŸ”‹' },
            { id: 'port-smartphone', label: 'Connecteur de charge', icon: 'âš¡' },
            { id: 'camera-smartphone', label: 'CamÃ©ra', icon: 'ðŸ“·' }
        ],
        tablette: [
            { id: 'screen-tablette', label: 'Dalle LCD', icon: 'ðŸ–¥ï¸' },
            { id: 'battery-tablette', label: 'Batterie', icon: 'ðŸ”‹' },
            { id: 'port-tablette', label: 'Connectique', icon: 'ðŸ”Œ' },
            { id: 'frame-tablette', label: 'ChÃ¢ssis', icon: 'ðŸ§±' }
        ],
        console: [
            { id: 'hdmi-console', label: 'Port HDMI', icon: 'ðŸ”—' },
            { id: 'cooling-console', label: 'Refroidissement', icon: 'â„ï¸' },
            { id: 'power-console', label: 'Alimentation', icon: 'âš™ï¸' },
            { id: 'controller-console', label: 'Manettes et sticks', icon: 'ðŸ•¹ï¸' }
        ],
        laptop: [
            { id: 'keyboard-laptop', label: 'Clavier', icon: 'âŒ¨ï¸' },
            { id: 'battery-laptop', label: 'Batterie', icon: 'ðŸ”‹' },
            { id: 'ssd-laptop', label: 'Stockage / SSD', icon: 'ðŸ’¾' },
            { id: 'thermal-laptop', label: 'Thermique', icon: 'ðŸŒ¡ï¸' }
        ],
        microsoudure: [
            { id: 'rebillage', label: 'Rebillage BGA', icon: 'ðŸ§©' },
            { id: 'pads', label: 'Reconstruction de pads', icon: 'ðŸª›' },
            { id: 'ic-replacement', label: 'Remplacement IC', icon: 'âš™ï¸' },
            { id: 'microsoudure-diagnostic', label: 'Diagnostic avancÃ©', icon: 'ðŸ”' }
        ],
        special: [
            { id: 'stabilisation', label: 'Stabilisation drone', icon: 'ðŸ›¸' },
            { id: 'firmware', label: 'Firmware', icon: 'ðŸ’¿' },
            { id: 'audio-tuning', label: 'RÃ©glages audio', icon: 'ðŸŽšï¸' },
            { id: 'optique', label: 'Optique / capteurs', icon: 'ðŸ”­' }
        ],
        default: [
            { id: 'diagnostic', label: 'Diagnostic complet', icon: 'ðŸ”' },
            { id: 'nettoyage', label: 'Nettoyage interne', icon: 'ðŸ§¼' },
            { id: 'maintenance', label: 'Maintenance prÃ©ventive', icon: 'ðŸ› ï¸' },
            { id: 'maj', label: 'Mise Ã  jour', icon: 'â¬†ï¸' }
        ]
    };

    const getBrandOptions = deviceId => brandOptions[deviceId] || brandOptions.default;
    const getModelOptions = brandId => modelOptions[brandId] || modelOptions.default;
    const getRepairOptions = deviceId => repairOptions[deviceId] || repairOptions.default;

    const toggleFocus = (row, enable) => {
        if (!row) {
            return;
        }
        row.querySelectorAll('[role="option"]').forEach(option => {
            option.setAttribute('tabindex', enable ? '0' : '-1');
        });
        row.querySelectorAll('button').forEach(button => {
            if (button.classList.contains('summary-action')) {
                button.disabled = !enable;
                return;
            }
            if (button.dataset.scrollAction || button.dataset.action === 'back') {
                button.disabled = !enable;
            }
        });
    };

    const setRowVisibility = (level, visible) => {
        if (level === 'device') {
            return;
        }
        const row = levelRows.get(level);
        if (!row) {
            return;
        }
        if (visible) {
            row.classList.remove('is-collapsed');
            row.classList.add('is-active');
            row.setAttribute('aria-hidden', 'false');
            toggleFocus(row, true);
            const gallery = galleries.get(level);
            if (gallery && gallery.id) {
                requestAnimationFrame(() => refreshScrollWrapper(gallery.id, { reset: true }));
            }
        } else {
            row.classList.add('is-collapsed');
            row.classList.remove('is-active');
            row.setAttribute('aria-hidden', 'true');
            toggleFocus(row, false);
        }
    };

    const clearSelection = level => {
        const row = levelRows.get(level);
        if (!row) {
            return;
        }
        row.querySelectorAll('[data-flow-value]').forEach(card => {
            card.classList.remove('is-selected');
            if (card.getAttribute('role') === 'option') {
                card.setAttribute('aria-selected', 'false');
            }
        });
    };

    const markSelection = (level, activeId) => {
        const row = levelRows.get(level);
        if (!row) {
            return;
        }
        row.querySelectorAll('[data-flow-value]').forEach(card => {
            const isMatch = card.dataset.flowValue === activeId;
            card.classList.toggle('is-selected', isMatch);
            if (card.getAttribute('role') === 'option') {
                card.setAttribute('aria-selected', isMatch ? 'true' : 'false');
            }
        });
    };

    const updateSummary = () => {
        Object.entries(summaryFields).forEach(([key, element]) => {
            if (!element) {
                return;
            }
            const container = summaryItems[key];
            const selection = selectionState[key];
            if (selection && selection.label) {
                element.textContent = selection.label;
                if (container) {
                    container.dataset.summaryEmpty = 'false';
                }
            } else {
                element.textContent = '-';
                if (container) {
                    container.dataset.summaryEmpty = 'true';
                }
            }
        });
    };

    const resetFromIndex = startIndex => {
        for (let i = startIndex; i < flowLevels.length; i += 1) {
            const level = flowLevels[i];
            if (level !== 'device') {
                setRowVisibility(level, false);
            }
            selectionState[level] = null;
            clearSelection(level);
            if (level !== 'device' && level !== 'summary') {
                const gallery = galleries.get(level);
                if (gallery) {
                    gallery.innerHTML = '';
                }
            }
        }
        updateSummary();
    };

    const buildCard = (level, option) => {
        const card = document.createElement('article');
        card.className = 'gallery-card';
        card.dataset.flowValue = option.id;
        card.setAttribute('role', 'option');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-label', option.label);
        card.setAttribute('aria-selected', 'false');

        const icon = document.createElement('span');
        icon.className = 'gallery-card__icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = option.icon;

        const heading = document.createElement('h4');
        heading.textContent = option.label;

        card.append(icon, heading);

        card.addEventListener('click', () => handleSelect(level, option));
        card.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                handleSelect(level, option);
            }
        });

        return card;
    };

    const renderFlowOptions = (level, options) => {
        const gallery = galleries.get(level);
        const row = levelRows.get(level);
        if (!gallery || !row) {
            return;
        }

        gallery.innerHTML = '';

        const fragment = document.createDocumentFragment();
        options.forEach(option => {
            fragment.append(buildCard(level, option));
        });

        gallery.append(fragment);
        if (gallery.id) {
            refreshScrollWrapper(gallery.id, { reset: true });
        }
        toggleFocus(row, true);
        markSelection(level, selectionState[level]?.id || null);
    };

    const openNextLevel = level => {
        switch (level) {
            case 'brand':
                if (!selectionState.device) {
                    return;
                }
                renderFlowOptions('brand', getBrandOptions(selectionState.device.id));
                setRowVisibility('brand', true);
                break;
            case 'model':
                if (!selectionState.brand) {
                    return;
                }
                renderFlowOptions('model', getModelOptions(selectionState.brand.id));
                setRowVisibility('model', true);
                break;
            case 'repair':
                if (!selectionState.device) {
                    return;
                }
                renderFlowOptions('repair', getRepairOptions(selectionState.device.id));
                setRowVisibility('repair', true);
                break;
            case 'summary':
                updateSummary();
                setRowVisibility('summary', true);
                break;
            default:
                break;
        }
    };

    const handleSelect = (level, option) => {
        if (!option) {
            return;
        }

        const stored = selectionState[level];
        if (stored && stored.id === option.id) {
            // If already selected, still ensure next levels are visible.
        }

        selectionState[level] = { id: option.id, label: option.label };
        markSelection(level, option.id);

        const levelIndex = flowLevels.indexOf(level);
        resetFromIndex(levelIndex + 1);

        const nextLevel = flowLevels[levelIndex + 1];
        if (nextLevel) {
            openNextLevel(nextLevel);
        }
    };

    const handleBack = level => {
        const levelIndex = flowLevels.indexOf(level);
        if (levelIndex <= 0) {
            return;
        }
        resetFromIndex(levelIndex);
        const previousLevel = flowLevels[levelIndex - 1];
        const previousRow = levelRows.get(previousLevel);
        if (previousRow) {
            previousRow.classList.remove('is-collapsed');
            previousRow.classList.add('is-active');
            previousRow.setAttribute('aria-hidden', 'false');
            toggleFocus(previousRow, true);
            const selectedCard = previousRow.querySelector('.is-selected');
            if (selectedCard) {
                selectedCard.focus();
            } else {
                const fallbackCard = previousRow.querySelector('[data-flow-value]');
                if (fallbackCard) {
                    fallbackCard.focus();
                }
            }
        }
    };

    const registerBackButtons = () => {
        levelRows.forEach((row, level) => {
            const backButton = row.querySelector('[data-action="back"]');
            if (!backButton) {
                return;
            }
            backButton.addEventListener('click', () => handleBack(level));
            backButton.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    handleBack(level);
                }
            });
        });
    };

    const bindDeviceCards = () => {
        const deviceRow = levelRows.get('device');
        if (!deviceRow) {
            return;
        }
        deviceRow.querySelectorAll('[data-flow-value]').forEach(card => {
            const value = card.dataset.flowValue;
            const label = card.querySelector('h4')?.textContent.trim() || value;
            card.setAttribute('aria-selected', 'false');
            card.addEventListener('click', () => handleSelect('device', { id: value, label }));
            card.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    handleSelect('device', { id: value, label });
                }
            });
        });
    };

    registerBackButtons();
    bindDeviceCards();
    updateSummary();
}

document.addEventListener('DOMContentLoaded', () => {
    initScrollWrappers();
    initServicesAutoScroll();
    initCarousel();
    initRepairFlow();
});




