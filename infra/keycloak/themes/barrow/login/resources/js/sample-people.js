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

  // Coming back with the browser's Back button can restore the page with the buttons still off.
  window.addEventListener('pageshow', () => {
    for (const b of box.querySelectorAll('button')) b.disabled = false;
  });
});
