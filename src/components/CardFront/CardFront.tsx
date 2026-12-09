import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Card } from '../../types';
import styles from './CardFront.module.css';

/**
 * 207 张完整卡面。
 * 用 Vite 的 glob 以 URL 方式引入，打包后每张图独立落盘。
 */
const CARD_ART = import.meta.glob('../../assets/cards-full/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const ART_BY_ID: Record<string, string> = {};
for (const [path, url] of Object.entries(CARD_ART)) {
  const cardId = path.match(/([^/]+)\.webp$/)?.[1];
  if (cardId) ART_BY_ID[cardId] = url;
}

function artFor(cardId: string): string | undefined {
  return ART_BY_ID[cardId];
}

interface CardFrontProps {
  card: Card;
  /** 是否已点亮（未点亮 = 灰色锁卡，不加载完整卡面） */
  lit: boolean;
}

function accentOf(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#4a90d9';
}

/**
 * 卡片正面：直接展示完整卡面图。
 * 点亮：整张卡面（标题、章节、插图、知识点、卡号）。
 * 未点亮：灰色锁卡，不暴露卡名和答案。
 * 图片缺失：主题色 + 首字 + 名称/章节的兜底卡。
 */
export default function CardFront({ card, lit }: CardFrontProps) {
  const [artFailed, setArtFailed] = useState(false);
  const accent = accentOf(card.accentColor);
  const style = { '--accent': accent } as CSSProperties;
  const artSrc = artFor(card.cardId);

  useEffect(() => {
    setArtFailed(false);
  }, [card.cardId]);

  if (!lit) {
    return (
      <div className={`${styles.front} ${styles.unlit}`} style={style}>
        <div className={styles.lockArt}>
          <span className={styles.lockGlyph} aria-hidden="true">
            ?
          </span>
          <span className={styles.lockIcon} aria-hidden="true">
            锁
          </span>
        </div>
        <div className={styles.lockInfo}>
          <div className={styles.lockName}>未点亮</div>
          <div className={styles.lockMeta}>
            {card.source === 'achievement' ? '达成相关成就即可点亮' : '答对相关题目即可点亮'}
          </div>
        </div>
      </div>
    );
  }

  if (artSrc && !artFailed) {
    return (
      <div className={`${styles.front} ${styles.full}`} style={style}>
        <img
          className={styles.fullImg}
          src={artSrc}
          alt={card.name}
          draggable={false}
          loading="lazy"
          decoding="async"
          onError={() => setArtFailed(true)}
        />
      </div>
    );
  }

  return (
    <div className={`${styles.front} ${styles.fallback}`} style={style}>
      <div className={styles.fallbackArt}>
        <span className={styles.fallbackGlyph}>{card.name.slice(0, 1)}</span>
      </div>
      <div className={styles.fallbackInfo}>
        <div className={styles.fallbackName}>{card.name}</div>
        <div className={styles.fallbackMeta}>{card.chapter}</div>
      </div>
    </div>
  );
}