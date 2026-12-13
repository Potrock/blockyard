import { Columns2, FlaskConical, Gamepad2, X } from 'lucide';
import { h } from '../ui/dom';
import { tool } from './source';
import { StudioViewport, type LiveTarget, type RequestTool } from './viewport';
import type { TestLab, TestDraft, AskAboutTest } from './tests/lab';
import './playtest.css';

export class Playtest {
  readonly root = h('section.game-lab', { 'aria-label': 'Playtest' });
  private viewport?: StudioViewport;
  private lab?: TestLab;
  private loading = false;
  private disposed = false;
  private readonly play = tool(Gamepad2, 'Play preview', () => this.mode(false), 'Play');
  private readonly tests = tool(FlaskConical, 'Run tests', () => this.mode(true), 'Tests');
  private readonly split = tool(Columns2, 'Split editor', () => {
    this.split.setAttribute('aria-pressed', String(this.root.classList.toggle('split')));
  });
  private readonly testsPanel = h('div.lab-tests');

  constructor(
    private target: LiveTarget,
    private endpoint: string,
    private avatar: string,
    private request: RequestTool,
    close: () => void,
    private ask: AskAboutTest,
    private drafts: Map<string, TestDraft>,
  ) {
    const bar = h('div.lab-bar', {}, this.play, this.tests, this.split, tool(X, 'Close playtest', close));
    this.root.append(bar, this.testsPanel);
    this.update(target);
    this.mode(!target.play);
  }

  update(target: LiveTarget) {
    this.target = target;
    this.play.disabled = !target.play;
    this.viewport?.update(target);
    this.lab?.update(target);
  }

  dispose() {
    this.disposed = true;
    this.lab?.dispose();
    this.viewport?.dispose();
    this.root.remove();
  }

  private mode(tests: boolean) {
    this.play.setAttribute('aria-pressed', String(!tests));
    this.tests.setAttribute('aria-pressed', String(tests));
    this.testsPanel.hidden = !tests;
    if (tests) {
      this.viewport?.dispose();
      this.viewport = undefined;
      if (!this.lab && !this.loading) void this.openLab();
      else this.lab?.refresh();
    } else if (!this.viewport) {
      this.viewport = new StudioViewport(this.target, this.endpoint, this.avatar, this.request);
      this.root.append(this.viewport.root);
    }
  }

  private async openLab() {
    this.loading = true;
    this.testsPanel.replaceChildren(h('div.lab-results', {}, 'Opening tests…'));
    try {
      const { TestLab } = await import('./tests/lab');
      if (!this.disposed) this.lab = new TestLab(this.testsPanel, this.target, this.request, this.ask, this.drafts);
    } catch {
      this.testsPanel.replaceChildren(h('p.studio-alert', {}, 'Could not load tests. Select Tests to retry.'));
    } finally {
      this.loading = false;
    }
  }
}
