import React, { ReactNode } from 'react';
import CinnySVG from '../../../../public/res/svg/cinny.svg';
import { isMacOS } from '../../utils/user-agent';
import * as css from './DesktopWindow.css';

export function DesktopWindow({ children }: { children: ReactNode }) {
  const mac = isMacOS();
  return (
    <>
      <header className={css.TitleBar}>
        <span className={mac ? css.CenteredTitle : css.Title}>
          {!mac && <img src={CinnySVG} width={16} height={16} alt="" draggable={false} />}
          Cinny
        </span>
      </header>
      <div className={css.Content}>{children}</div>
    </>
  );
}
