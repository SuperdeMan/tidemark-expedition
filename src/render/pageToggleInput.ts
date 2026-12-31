// Replay masks encode a held button. Two separate presses on adjacent ticks
// need one released tick between them. Limit buffering to a single pending
// press, and never synthesize input when replaying an existing tape.
export class PageToggleInput {
  private down = false;
  private pending = false;

  press() {
    this.pending = true;
  }

  cancel() {
    this.pending = false;
  }

  sample(keyHeld: boolean, padEdge: boolean) {
    if (padEdge) this.press();
    if (this.down && this.pending) {
      this.down = false;
    } else {
      this.down = this.pending || keyHeld;
      this.pending = false;
    }
    return this.down;
  }
}
