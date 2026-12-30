/**
 * The modulo plugin API, version 0. It may change until version 1.
 *
 * A plugin runs in the app's own page, so its CSS can use every token in `ui/styles/tokens.css`,
 * such as `var(--accent)` or `font: var(--font-code)`. They follow the theme.
 *
 * It is a folder, or a link to one, at `~/.modulo/plugins/<name>`:
 * `ln -s ~/work/chat ~/.modulo/plugins/chat`. When one of its files changes, the plugin is reloaded and
 * its panes are opened again. Files in `node_modules`, `target` and folders that start with a dot are not watched.
 *
 * An error it does not catch turns the plugin off until its files change. Errors and starts are
 * written to `~/.modulo/logs/<name>.log`.
 */

/** The plugin's `plugin.json`. Paths are relative to its folder, like `src/main.js`: letters,
 * digits, `_`, `-` and `.`, and no part that starts with a dot. */
export interface Manifest {
  /** Lowercase letters, digits and dashes. The folder has the same name. */
  name: string;
  version: string;
  /** The version of this API that the plugin needs. */
  api: 0;
  /** A JavaScript module that exports `activate`. */
  script: string;
  css?: string;
  /** A program that goes on when the app is closed, like `bin/helper`. It must be executable. See `Helper`. */
  helper?: string;
}

/** What `script` exports. */
export type Activate = (modulo: Modulo) => void | Deactivate | Promise<void | Deactivate>;

/** Called when the plugin is reloaded or turned off, to stop its timers and listeners. Its pane types,
 * commands and CSS are taken away without it. */
export type Deactivate = () => void;

export interface Modulo {
  readonly version: 0;
  panes: {
    /** Throws when the type is taken. The app has `terminal`, `web` and `html`. */
    register<Options extends object>(type: PaneType<Options>): void;
    /** Opens a pane beside the current one and focuses it. Gives its id, or `null` when it could not.
     * `modulo pane open --type NAME --options JSON` does the same from a terminal. */
    open(pane: NewPane): Promise<string | null>;
    /** Changes the options of any pane, like `modulo pane update`. Those left out stay as they are. */
    update(id: string, options: object): Promise<void>;
    focus(id: string): void;
    close(id: string): Promise<void>;
  };
  commands: {
    /** Adds a command to the palette. Throws when the id is taken. */
    register(command: Command): void;
  };
  helpers: {
    /** Listens to the helper of a pane, which may be running already. Only `start` starts one.
     * Throws when `plugin.json` has no `helper`. */
    connect<Message = unknown>(paneId: string, listeners: HelperListeners<Message>): Helper;
  };
  frames: {
    /** Shows HTML that the plugin did not write itself, such as a model's reply. It has the app's look and
     * may run scripts, but reaches neither the app nor the user's files. */
    open(frame: NewFrame): Frame;
  };
  /** Where the user is working: the folder of the focused terminal, or of the space when another pane is
   * focused. `null` when there is none, or when it is on another machine. */
  currentFolder(): string | null;
  /** Call this when a title, an icon or a status has changed. */
  refresh(): void;
}

/**
 * The helper of one pane. It runs in a terminal of its own that is not shown, until it ends by itself or
 * its pane is closed, which hangs up on it (SIGHUP). The app quitting does not end it.
 *
 * It reads messages from stdin, which never ends, and writes them to stdout, both as one line of JSON
 * each. Flush after every line. All it wrote is kept until the pane is closed. Its stderr is the
 * terminal: `hc read modulo-helper-<pane id>` shows it.
 */
export interface Helper {
  /** Does nothing when it is running. */
  start(options?: HelperStart): Promise<void>;
  /** Sends anything that JSON can hold. Messages keep their order. Rejects when the helper is not running or closed its input. */
  send(message: unknown): Promise<void>;
  /** Also takes back a `start` that is still waiting. A `start` after it runs a new one. */
  stop(): Promise<void>;
  /** Stops listening and leaves the helper running. Happens by itself when the pane is closed or the plugin ends. */
  disconnect(): void;
}

export interface HelperStart {
  args?: string[];
  /** Where it runs. The home folder when left out. */
  folder?: string;
}

export interface HelperListeners<Message = unknown> {
  /** Continue after this `position`. Everything is replayed when left out. */
  after?: number;
  /** Lines that are not JSON go to the plugin's log instead. */
  onMessage?(message: Message, position: number): void;
  /** Called once, after what was missed. Call `start` here when it is not running and should be. */
  onCaughtUp?(isRunning: boolean): void;
  /** The helper ended. Call `start` here to run it again. Not called when the pane is closed. */
  onExit?(): void;
}

export interface NewFrame {
  html: string;
  /** Read out by screen readers. */
  title?: string;
  /** A form was submitted, with a button's `name` and `value` too. A name used more than once has a list.
   * Not called when the page prevents it. */
  onSubmit?(values: Record<string, string | string[]>): void;
}

export interface Frame {
  /** Put it in the pane. It is as tall as its page, up to its `max-height`. The page starts over when
   * this is moved, its tab is shown again, or anything in the tab's layout changes, like the size or number of
   * its panes or its name. It gets back what was typed in its forms, and nothing else. */
  readonly element: HTMLElement;
  /** Takes it away for good. Happens by itself when the plugin ends, but not when the pane is closed. */
  close(): void;
}

export interface NewPane {
  type: string;
  options?: object;
  /** `right` when left out. */
  place?: 'left' | 'right' | 'up' | 'down' | 'tab';
}

/** A pane as it was last saved. */
export interface Pane<Options extends object = object> {
  readonly id: string;
  readonly options: Partial<Options>;
}

/** `title`, `icon` and `status` are called on every redraw, also for panes that are not open yet. */
export interface PaneType<Options extends object = object> {
  type: string;
  title(pane: Pane<Options>): string;
  /** A name from `ui/spaces/icons.js`. A robot when left out. */
  icon?(pane: Pane<Options>): string;
  /** Drives the dots, the alerts and the sidebar's Agents section. `null` when there is nothing to say. */
  status?(pane: Pane<Options>): Status | null;
  /** Offers the type, beside Terminal and Web, when a pane is split from its menu. Not offered when left out. */
  split?: SplitChoice<Options>;
  /** Called the first time the pane is shown. Its `options` are the ones saved, also after a restart. */
  open(pane: OpenPane<Options>): PaneView<Options> | void;
}

export interface SplitChoice<Options extends object = object> {
  label: string;
  /** A name from `ui/spaces/icons.js`. A puzzle piece when left out. */
  icon?: string;
  /** What the new pane starts with, asked when it is chosen. Nothing when left out. */
  options?(): Partial<Options>;
}

export interface OpenPane<Options extends object = object> extends Pane<Options> {
  /** Empty, and fills the pane. It is kept while the pane is out of sight. */
  readonly element: HTMLElement;
  /** Keeps these options for the next start. Those left out stay as they are. */
  save(options: Partial<Options>): Promise<void>;
}

export interface PaneView<Options extends object = object> {
  /** The options were changed from outside, with `modulo pane update` or `panes.update`. Not called for `save`. */
  update?(options: Partial<Options>): void;
  /** The pane was given the keyboard. */
  focus?(): void;
  /** Files were dropped on the pane. Without this, dropping does nothing. */
  drop?(paths: string[]): void;
  /** The theme changed. Only needed for what CSS does not reach, like a canvas. */
  restyle?(): void;
  /** The pane is gone for good. Not called when the app quits, or when the plugin is reloaded or turned off. */
  close?(): void;
}

export interface Status {
  state: 'idle' | 'working' | 'blocked' | 'done' | 'error';
  /** When it last changed, in milliseconds since 1970. */
  since?: number;
  /** Shown in the notification. */
  message?: string;
}

export interface Command {
  /** Like `chat.new`. */
  id: string;
  title: string;
  /** More words to find it by. */
  keywords?: string;
  run(): void;
}
