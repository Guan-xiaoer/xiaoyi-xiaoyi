import type { CSSProperties } from 'react';
import type { Card } from '../../types';
import styles from './CardBack.module.css';

interface CardBackProps {
  card: Card;
  /** sm = 网格里的小卡；lg = 放大查看 */
  size?: 'sm' | 'lg';
}

function accentOf(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#4a90d9';
}

/**
 * 卡片背面：题库知识点条目 + 出处。
 * 小卡每条最多两行，完整内容点开放大看。
 * 3D 翻转时本面自带 rotateY(180deg)，翻过来文字才是正的。
 */
export default function CardBack({ card, size = 'sm' }: CardBackProps) {
  const style = { '--accent': accentOf(card.accentColor) } as CSSProperties;
  const large = size === 'lg';

  return (
    <div className={`${styles.back} ${large ? styles.lg : ''}`} style={style}>
      <div className={styles.head}>
        <span className={styles.rarity}>{card.rarity}</span>
        <span className={styles.name}>{card.name}</span>
      </div>

      <ul className={styles.points}>
        {card.back.keyPoints.map((point, i) => (
          <li key={i} className={styles.point}>
            <span className={styles.num}>{i + 1}</span>
            <span className={large ? styles.textLg : styles.text}>{point}</span>
          </li>
        ))}
      </ul>

      <div className={styles.foot}>
        {large ? `${card.chapter} · 关联题 ${card.linkedQuestions.length} 道` : card.chapter}
      </div>
    </div>
  );
}
