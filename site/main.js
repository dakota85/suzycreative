(() => {
  const root = document.documentElement;

  // Start the hero animation once the webfonts are in (or after 800ms), so the headline doesn't reflow mid-motion.
  const start = () => root.classList.add('is-ready');
  if (document.fonts && document.fonts.ready) {
    Promise.race([document.fonts.ready, new Promise((resolve) => setTimeout(resolve, 800))]).then(start);
  } else {
    start();
  }

  // Hairline under the sticky header once the page scrolls.
  const header = document.querySelector('.site-header');
  const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  // Sections ease in as they enter the viewport.
  const revealables = document.querySelectorAll('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    revealables.forEach((el) => observer.observe(el));
  } else {
    revealables.forEach((el) => el.classList.add('is-visible'));
  }

  // Inquiry form ------------------------------------------------------------
  const form = document.getElementById('inquiry-form');
  if (!form) return;

  const status = form.querySelector('.form-status');
  const submit = form.querySelector('[type="submit"]');
  const suzyEmail = form.dataset.email;

  // Tag each inquiry with where the visitor came from (ad, outreach email, Instagram...).
  const params = new URLSearchParams(window.location.search);
  const utm = ['utm_source', 'utm_medium', 'utm_campaign'].map((key) => params.get(key)).filter(Boolean);
  form.elements.source.value = utm.join(' / ') || document.referrer || 'direct';

  // If sending fails, keep what they typed and give them Suzy's address instead.
  const showError = () => {
    status.className = 'form-status is-error';
    status.textContent = form.dataset.errorText || 'Sorry, that didn’t go through. ';
    const link = document.createElement('a');
    link.href = `mailto:${suzyEmail}`;
    link.textContent = `${form.dataset.errorLink || 'Email Suzy at'} ${suzyEmail}`;
    status.append(link, '.');
  };

  const showThanks = () => {
    const thanks = document.createElement('div');
    thanks.className = 'thanks';
    thanks.tabIndex = -1;
    const heading = document.createElement('h3');
    heading.textContent = form.dataset.thanksTitle || 'Thank you.';
    const note = document.createElement('p');
    note.textContent = form.dataset.thanks || 'Your inquiry is on its way to Suzy. She’ll be in touch soon.';
    thanks.append(heading, note);
    form.replaceChildren(thanks);
    thanks.focus();
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (form.elements.botcheck.checked) return;

    const data = new FormData(form);

    submit.disabled = true;
    status.className = 'form-status';
    status.textContent = form.dataset.sending || 'Sending…';
    try {
      const response = await fetch(form.action, { method: 'POST', body: data, headers: { Accept: 'application/json' } });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || `HTTP ${response.status}`);
      showThanks();
    } catch (error) {
      submit.disabled = false;
      showError();
    }
  });
})();
