import Phaser from "phaser";
import { useEffect, useRef } from "react";

class ArenaScene extends Phaser.Scene {
  create() {
    this.add.rectangle(480, 260, 960, 520, 0x151a25);
    this.add.circle(480, 190, 96, 0x272d3c);
    this.add.rectangle(480, 442, 960, 156, 0x212838);
    this.add.rectangle(480, 365, 960, 2, 0x536279);

    this.add.rectangle(250, 318, 46, 92, 0xf16861);
    this.add.rectangle(710, 318, 46, 92, 0x69c6d6);
  }
}

export function Arena() {
  const parent = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!parent.current) return;

    const game = new Phaser.Game({
      type: Phaser.AUTO,
      parent: parent.current,
      width: 960,
      height: 520,
      scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
      scene: ArenaScene,
      banner: false,
    });

    return () => game.destroy(true);
  }, []);

  return <div className="arena" ref={parent} role="img" aria-label="Arena z dwiema postaciami" />;
}
