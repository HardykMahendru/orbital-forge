import { COLORS, ARENA } from '../config/constants.js';
import { BLUEPRINTS, ORB_SKINS, ACHIEVEMENTS, getBlueprintCost } from '../config/meta.js';
import { SaveSystem } from '../systems/SaveSystem.js';
import { AudioSystem } from '../systems/AudioSystem.js';

export class HangarScene extends Phaser.Scene {
  constructor() {
    super('HangarScene');
  }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.BG_DEEP);
    this.cameras.main.fadeIn(220, 7, 11, 20);
    this.activeTab = 'BLUEPRINTS';

    this.add.text(0, -340, 'FORGE HANGAR', {
      fontSize: '34px',
      fontStyle: 'bold',
      color: '#00f0ff',
      letterSpacing: 2
    }).setOrigin(0.5);

    this.shardsText = this.add.text(0, -296, '', {
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#ffb703'
    }).setOrigin(0.5);

    this.tabButtons = {};
    const tabs = [
      { id: 'BLUEPRINTS', label: 'BLUEPRINTS', x: -175 },
      { id: 'SKINS', label: 'ORB SKINS', x: 0 },
      { id: 'ACHIEVEMENTS', label: 'ACHIEVEMENTS', x: 175 }
    ];

    tabs.forEach((t) => {
      const btn = this.add.text(t.x, -242, t.label, {
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#94a3b8',
        backgroundColor: '#0f1b33',
        padding: { x: 16, y: 9 }
      }).setOrigin(0.5).setInteractive({ useHandCursor: true });

      btn.on('pointerdown', () => {
        AudioSystem.playClick();
        this.activeTab = t.id;
        this.input.keyboard?.once('keydown-ESC', () => {
      AudioSystem.playClick();
      this.scene.start('MenuScene');
    });
    this.renderContent();
      });
      this.tabButtons[t.id] = btn;
    });

    this.contentGroup = this.add.container(0, 0);

    const backBtn = this.add.text(0, 355, 'BACK TO MENU', {
      fontSize: '19px',
      fontStyle: 'bold',
      color: '#00f0ff',
      backgroundColor: '#132038',
      padding: { x: 26, y: 12 }
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    backBtn.on('pointerdown', () => {
      AudioSystem.playClick();
      this.cameras.main.fadeOut(180, 7, 11, 20);
      this.cameras.main.once('camerafadeoutcomplete', () => {
        this.scene.start('MenuScene');
      });
    });

    this.renderContent();
    this.applyCameraLayout();
    this.scale.on('resize', this.applyCameraLayout, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.applyCameraLayout, this));
  }

  renderContent() {
    const save = SaveSystem.get();
    this.shardsText.setText(`STAR SHARDS AVAILABLE: ♦ ${save.starShards}`);

    Object.entries(this.tabButtons).forEach(([id, btn]) => {
      const active = id === this.activeTab;
      btn.setColor(active ? '#00f0ff' : '#94a3b8');
      btn.setBackgroundColor(active ? '#192d52' : '#0f1b33');
    });

    this.contentGroup.removeAll(true);

    if (this.activeTab === 'BLUEPRINTS') {
      BLUEPRINTS.forEach((bp, idx) => {
        const y = -155 + idx * 96;
        const rank = SaveSystem.getBlueprintRank(bp.id);
        const maxed = rank >= bp.maxRank;
        const cost = getBlueprintCost(bp, rank);
        const canAfford = !maxed && save.starShards >= cost;

        const card = this.add.rectangle(0, y, 540, 82, 0x0f1b33, 0.95)
          .setStrokeStyle(1.5, maxed ? COLORS.MINT_SHARD : COLORS.SLATE_LINE);

        const title = this.add.text(-248, y - 16, `${bp.name}  [RANK ${rank}/${bp.maxRank}]`, {
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffffff'
        }).setOrigin(0, 0.5);

        const desc = this.add.text(-248, y + 14, bp.desc, {
          fontSize: '18px',
          color: '#94a3b8'
        }).setOrigin(0, 0.5);

        const btnLabel = maxed ? 'MAXED' : `UPGRADE ♦ ${cost}`;
        const buyBtn = this.add.text(245, y, btnLabel, {
          fontSize: '18px',
          fontStyle: 'bold',
          color: maxed ? '#00f5a0' : (canAfford ? '#ffb703' : '#64748b'),
          backgroundColor: canAfford ? '#1c2d4a' : '#0b1324',
          padding: { x: 14, y: 9 }
        }).setOrigin(1, 0.5);

        if (canAfford) {
          buyBtn.setInteractive({ useHandCursor: true });
          buyBtn.on('pointerdown', () => {
            if (SaveSystem.buyBlueprint(bp.id)) {
              AudioSystem.playLevelUp();
              this.renderContent();
            }
          });
        }

        this.contentGroup.add([card, title, desc, buyBtn]);
      });
    } else if (this.activeTab === 'SKINS') {
      ORB_SKINS.forEach((skin, idx) => {
        const y = -155 + idx * 96;
        const unlocked = save.unlockedSkins.includes(skin.id);
        const equipped = save.equippedSkin === skin.id;
        const canBuy = !unlocked && skin.cost > 0 && save.starShards >= skin.cost;

        const card = this.add.rectangle(0, y, 540, 82, 0x0f1b33, 0.95)
          .setStrokeStyle(1.5, equipped ? skin.color : COLORS.SLATE_LINE);

        const preview = this.add.image(-220, y, 'orb-core').setTint(skin.color).setScale(1.1);
        const title = this.add.text(-180, y - 14, skin.name, {
          fontSize: '19px',
          fontStyle: 'bold',
          color: skin.hex
        }).setOrigin(0, 0.5);

        const sub = this.add.text(-180, y + 14, unlocked ? (equipped ? 'Currently Equipped' : 'Unlocked') : `Unlock: ${skin.unlockText}`, {
          fontSize: '18px',
          color: '#94a3b8'
        }).setOrigin(0, 0.5);

        const actionLabel = equipped ? 'EQUIPPED' : (unlocked ? 'EQUIP' : (skin.cost > 0 ? `UNLOCK ♦ ${skin.cost}` : 'LOCKED'));
        const actionBtn = this.add.text(245, y, actionLabel, {
          fontSize: '18px',
          fontStyle: 'bold',
          color: equipped ? '#00f5a0' : (unlocked || canBuy ? '#00f0ff' : '#64748b'),
          backgroundColor: unlocked || canBuy ? '#1c2d4a' : '#0b1324',
          padding: { x: 16, y: 9 }
        }).setOrigin(1, 0.5);

        if ((unlocked && !equipped) || canBuy) {
          actionBtn.setInteractive({ useHandCursor: true });
          actionBtn.on('pointerdown', () => {
            if (SaveSystem.selectOrBuySkin(skin.id)) {
              AudioSystem.playClick();
              this.renderContent();
            }
          });
        }

        this.contentGroup.add([card, preview, title, sub, actionBtn]);
      });
    } else {
      ACHIEVEMENTS.forEach((ach, idx) => {
        const y = -165 + idx * 80;
        const done = save.achievements.includes(ach.id);

        const card = this.add.rectangle(0, y, 540, 68, 0x0f1b33, 0.95)
          .setStrokeStyle(1.5, done ? COLORS.MINT_SHARD : COLORS.SLATE_LINE);

        const title = this.add.text(-248, y - 12, ach.name, {
          fontSize: '18px',
          fontStyle: 'bold',
          color: done ? '#00f5a0' : '#ffffff'
        }).setOrigin(0, 0.5);

        const desc = this.add.text(-248, y + 13, ach.desc, {
          fontSize: '18px',
          color: '#94a3b8'
        }).setOrigin(0, 0.5);

        const badge = this.add.text(245, y, done ? 'UNLOCKED' : `+${ach.reward} ♦`, {
          fontSize: '18px',
          fontStyle: 'bold',
          color: done ? '#00f5a0' : '#ffb703'
        }).setOrigin(1, 0.5);

        this.contentGroup.add([card, title, desc, badge]);
      });
    }
  }

  applyCameraLayout() {
    const cam = this.cameras.main;
    const { width, height } = this.scale;
    const zoom = Math.min(width / ARENA.LOGICAL_DESIGN_SIZE, height / (ARENA.LOGICAL_DESIGN_SIZE + 80));
    cam.setZoom(Math.max(0.25, zoom));
    cam.centerOn(0, 0);
  }
}
