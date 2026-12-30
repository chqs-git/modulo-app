const TYPE = 'template';

const FORM = `
  <form class="template-form">
    <label>Name <input name="who" required autocomplete="off"></label>
    <button>Greet</button>
    <output></output>
  </form>`;

function openGreeting({ element, options, save }) {
  element.innerHTML = FORM;
  const form = element.querySelector('form');
  const input = element.querySelector('input');
  const output = element.querySelector('output');

  function show({ who = '' }) {
    input.value = who;
    output.textContent = who && `Hello, ${who}!`;
  }

  form.onsubmit = (event) => {
    // Or the form would load another page over the whole app.
    event.preventDefault();
    const greeted = { who: input.value.trim() };
    show(greeted);
    save(greeted);
  };
  show(options);

  return { update: show, focus: () => input.focus() };
}

export function activate(modulo) {
  modulo.panes.register({
    type: TYPE,
    title: ({ options }) => (options.who ? `Greeting for ${options.who}` : 'Greeting'),
    icon: () => 'heart',
    split: { label: 'Greeting', icon: 'heart' },
    open: openGreeting,
  });
  modulo.commands.register({
    id: `${TYPE}.new`,
    title: 'New greeting',
    keywords: 'hello form',
    run: () => modulo.panes.open({ type: TYPE }),
  });
}
