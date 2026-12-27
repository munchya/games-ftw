import { AVALANCHE, POWDER } from '../data/hazards';
import type { Resort } from '../sim/resort';
import { button, el, setText } from './dom';

/** The snow window: how much there is, how dangerous it is, and whether guests may leave the slopes. */
export class SnowPanel {
  readonly node = el('section', 'money snow');
  private readonly depth = el('span');
  private readonly fresh = el('span');
  private readonly danger = el('span');
  private readonly scale = el('div', 'danger');
  private readonly why = el('small');
  private readonly off = el('span');
  private readonly offNote = el('small');
  private readonly allow: HTMLButtonElement;
  private readonly forbid: HTMLButtonElement;

  constructor(
    private readonly resort: Resort,
    close: () => void,
  ) {
    this.node.hidden = true;
    const shut = button('×', close, 'close');
    shut.setAttribute('aria-label', 'Close');
    const row = (name: string, value: HTMLElement, ...more: HTMLElement[]) => {
      const box = el('div', 'gauge');
      box.append(el('strong', '', name), value, ...more);
      return box;
    };
    this.scale.append(...AVALANCHE.names.map((_, i) => el('i', `level${i + 1}`)));
    this.allow = button('Allowed', () => (resort.offPiste = true));
    this.forbid = button('Closed', () => (resort.offPiste = false));
    const choice = el('div', 'actions');
    choice.append(this.allow, this.forbid);
    this.node.append(shut, el('h2', '', 'Snow'), row('Snow in the resort', this.depth), row('New snow', this.fresh), row('Avalanche danger', this.danger, this.scale, this.why), row('Skiing off the slopes', this.off, this.offNote, choice));
  }

  update(): void {
    if (this.node.hidden) return;
    const { resort } = this;
    const { weather } = resort;
    setText(this.depth, `${Math.round(weather.snow)} cm`);
    setText(this.fresh, `${Math.round(weather.fresh)} cm`);
    setText(this.danger, `${weather.danger} of 5, ${AVALANCHE.names[weather.danger - 1].toLowerCase()}`);
    [...this.scale.children].forEach((bar, i) => bar.classList.toggle('on', i < weather.danger));
    const closed = resort.slopes.filter(s => s.closed > 0).length;
    const risky = resort.slopes.filter(s => resort.risky(s)).length;
    setText(this.why, closed > 0
      ? `${closed} steep ${closed === 1 ? 'slope is' : 'slopes are'} closed. ${resort.patrolTeams} ski patrol ${resort.patrolTeams === 1 ? 'team is' : 'teams are'} at work.`
      : risky > 0 ? `From level ${AVALANCHE.closes}, your ${risky} steepest ${risky === 1 ? 'slope closes' : 'slopes close'} until ski patrol makes ${risky === 1 ? 'it' : 'them'} safe.` : 'None of your slopes is steep enough to be in danger.');
    const problem = resort.powderProblem;
    setText(this.off, resort.offSlopes > 0 ? `${resort.offSlopes} people` : (problem ?? 'Good powder!'));
    setText(this.offNote, `Good skiers love new snow: some leave the slopes, others walk up on touring skis. They need ${POWDER.enough} cm of new snow. At level ${POWDER.most} an avalanche can catch them.`);
    this.allow.setAttribute('aria-pressed', `${resort.offPiste}`);
    this.forbid.setAttribute('aria-pressed', `${!resort.offPiste}`);
  }
}
