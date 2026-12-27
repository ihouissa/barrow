// Lists the sample people above the sign-in form; one tap fills in the form and sends it.
// Loaded only when SAMPLE_SIGN_IN is set in infra/.env. The list comes from sample-people-data.js (`pnpm realm`).
document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('kc-form-login');
  const username = form?.querySelector('input[name="username"]');
  const password = form?.querySelector('input[name="password"]');
  const sample = window.BARROW_SAMPLE;
  if (!username || !password || !sample) return;

  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  };
  const list = (people) => {
    const ul = make('ul', 'sample-list');
    for (const person of people) {
      const button = make('button', 'sample-person');
      button.type = 'button';
      button.append(make('strong', '', person.name), make('span', '', person.hint));
      button.addEventListener('click', () => {
        username.value = person.email;
        password.value = sample.password;
        for (const b of box.querySelectorAll('button')) b.disabled = true;
        form.requestSubmit();
      });
      const li = make('li');
      li.append(button);
      ul.append(li);
    }
    return ul;
  };

  const box = make('section', 'sample-people');
  const title = make('h2', '', 'Test as a sample person');
  title.id = 'sample-people-title';
  box.setAttribute('aria-labelledby', title.id);
  const more = make('details');
  more.append(make('summary', '', 'More people'), list(sample.people.filter((p) => !p.main)));
  box.append(title, list(sample.people.filter((p) => p.main)), more, make('p', 'sample-or', 'Or sign in with an email'));
  form.before(box);

  // The apps name a sample person when they open this page by themselves. Only the first page has the hint in its
  // address, so a sign-in that fails stops here. Only this computer and Tailscale: never a public address.
  const hint = new URLSearchParams(location.search).get('login_hint');
  const near = /^(localhost|127\.0\.0\.1|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|[\w.-]+\.ts\.net)$/.test(location.hostname);
  if (near && hint && sample.people.some((p) => p.email === hint)) {
    username.value = hint;
    password.value = sample.password;
    form.requestSubmit();
  }

  // Coming back with the browser's Back button can restore the page with the buttons still off.
  window.addEventListener('pageshow', () => {
    for (const b of box.querySelectorAll('button')) b.disabled = false;
  });
});
