import { style, StyleRule } from '@vanilla-extract/css';
import { color } from 'folds';

export const TitleBar = style({
  appRegion: 'drag',
  userSelect: 'none',
  flexShrink: 0,
  height: 'env(titlebar-area-height, 32px)',
  backgroundColor: color.Background.Container,
  color: color.Background.OnContainer,
  borderBottom: `1px solid ${color.Background.ContainerLine}`,
} as StyleRule);

export const Title = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  height: '100%',
  marginLeft: 'env(titlebar-area-x, 0px)',
  width: 'env(titlebar-area-width, 100%)',
  paddingInline: 12,
  overflow: 'hidden',
  fontSize: 13,
  fontWeight: 500,
});

export const CenteredTitle = style([
  Title,
  {
    justifyContent: 'center',
    paddingLeft: 0,
    paddingRight: 'env(titlebar-area-x, 0px)',
  },
]);

export const Content = style({
  display: 'flex',
  flexDirection: 'column',
  flexGrow: 1,
  minHeight: 0,
});
