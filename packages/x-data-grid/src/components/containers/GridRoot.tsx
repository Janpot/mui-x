'use client';
import * as React from 'react';
import PropTypes from 'prop-types';
import clsx from 'clsx';
import useForkRef from '@mui/utils/useForkRef';
import ownerWindow from '@mui/utils/ownerWindow';
import { styled } from '@mui/material/styles';
import capitalize from '@mui/utils/capitalize';
import composeClasses from '@mui/utils/composeClasses';
import type { SxProps } from '@mui/system';
import type { Theme } from '@mui/material/styles';
import { fastMemo } from '@mui/x-internals/fastMemo';
import { forwardRef } from '@mui/x-internals/forwardRef';
import { GridRootStyles } from './GridRootStyles';
import { useCSSVariablesContext } from '../../utils/css/context';
import { useGridSelector } from '../../hooks/utils/useGridSelector';
import { useGridPrivateApiContext } from '../../hooks/utils/useGridPrivateApiContext';
import { useGridRootProps } from '../../hooks/utils/useGridRootProps';
import { getDataGridUtilityClass, gridClasses } from '../../constants/gridClasses';
import { gridDensitySelector } from '../../hooks/features/density/densitySelector';
import type { DataGridProcessedProps } from '../../models/props/DataGridProps';
import type { GridDensity } from '../../models/gridDensity';
import { useIsSSR } from '../../hooks/utils/useIsSSR';
import { GridHeader } from '../GridHeader';
import { GridBody, GridFooterPlaceholder } from '../base';
import { GridLiveRegion } from '../GridLiveRegion';

export interface GridRootProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * The system prop that allows defining system overrides as well as additional CSS styles.
   */
  sx?: SxProps<Theme>;
  sidePanel?: React.ReactNode;
}

type OwnerState = DataGridProcessedProps;

const useUtilityClasses = (ownerState: OwnerState, density: GridDensity) => {
  const { autoHeight, classes, showCellVerticalBorder } = ownerState;

  const slots = {
    root: [
      'root',
      autoHeight && 'autoHeight',
      `root--density${capitalize(density)}`,
      ownerState.slots.toolbar === null && 'root--noToolbar',
      'withBorderColor',
      showCellVerticalBorder && 'withVerticalBorder',
    ],
  };

  return composeClasses(slots, getDataGridUtilityClass, classes);
};

// Mirrors the box of `GridRootStyles` so swapping the placeholder for the grid doesn't shift layout.
const GridRootPlaceholder = styled('div', {
  name: 'MuiDataGrid',
  slot: 'RootPlaceholder',
})<{ ownerState: OwnerState }>(({ ownerState }) => ({
  flex: 1,
  boxSizing: 'border-box',
  borderWidth: '1px',
  borderStyle: 'solid',
  borderColor: 'transparent',
  height: ownerState.height ?? '100%',
  minHeight: ownerState.height ?? 0,
  maxHeight: ownerState.height,
  minWidth: 0,
}));

// Mount once the placeholder is within this distance of the viewport.
const DEFER_ROOT_MARGIN = '100% 0px';

interface IdleMountEntry {
  element: HTMLElement;
  mount: () => void;
}

// Offscreen grids mount one at a time when the browser is idle, in document order, so they are
// ready before the user scrolls to them without blocking the initial render.
const idleMountQueue: IdleMountEntry[] = [];
let idleMountScheduled = false;

function scheduleIdleMount(win: Window) {
  if (idleMountScheduled) {
    return;
  }
  idleMountScheduled = true;
  const run = () => {
    idleMountScheduled = false;
    idleMountQueue.sort((a, b) =>
      // eslint-disable-next-line no-bitwise
      a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    idleMountQueue.shift()?.mount();
    if (idleMountQueue.length > 0) {
      scheduleIdleMount(win);
    }
  };
  if (typeof win.requestIdleCallback === 'function') {
    win.requestIdleCallback(run);
  } else {
    win.setTimeout(run, 50);
  }
}

function useDeferredRendering(enabled: boolean) {
  const [isVisible, setIsVisible] = React.useState(
    () => !enabled || typeof IntersectionObserver === 'undefined',
  );
  const [placeholder, setPlaceholder] = React.useState<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (isVisible || !placeholder) {
      return undefined;
    }
    const reveal = () => setIsVisible(true);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          reveal();
        }
      },
      { rootMargin: DEFER_ROOT_MARGIN },
    );
    observer.observe(placeholder);
    const win = ownerWindow(placeholder);
    win.addEventListener('beforeprint', reveal);
    const idleEntry: IdleMountEntry = { element: placeholder, mount: reveal };
    idleMountQueue.push(idleEntry);
    scheduleIdleMount(win);
    return () => {
      observer.disconnect();
      win.removeEventListener('beforeprint', reveal);
      const index = idleMountQueue.indexOf(idleEntry);
      if (index !== -1) {
        idleMountQueue.splice(index, 1);
      }
    };
  }, [isVisible, placeholder]);

  return { isVisible: isVisible || !enabled, placeholderRef: setPlaceholder };
}

const GridRoot = forwardRef<HTMLDivElement, GridRootProps>(function GridRoot(props, ref) {
  const rootProps = useGridRootProps();
  const { className, children, sidePanel, ...other } = props;
  const apiRef = useGridPrivateApiContext();
  const density = useGridSelector(apiRef, gridDensitySelector);
  const rootElementRef = apiRef.current.rootElementRef;

  const rootMountCallback = React.useCallback(
    (node: HTMLElement | null) => {
      if (node === null) {
        return;
      }
      apiRef.current.publishEvent('rootMount', node);
    },
    [apiRef],
  );

  const handleRef = useForkRef(rootElementRef, ref, rootMountCallback);

  const ownerState = rootProps;

  const classes = useUtilityClasses(ownerState, density);
  const cssVariables = useCSSVariablesContext();

  const isSSR = useIsSSR();
  const deferEnabled =
    !rootProps.autoHeight &&
    (rootProps.unstable_deferRenderingUntilVisible ??
      // Prototype-only escape hatch so the docs can toggle the behavior at runtime.
      (typeof globalThis !== 'undefined' &&
        // eslint-disable-next-line no-underscore-dangle
        (globalThis as any).__MUI_X_DEFER_GRID_RENDERING__ === true));
  const { isVisible, placeholderRef } = useDeferredRendering(deferEnabled);

  if (isSSR) {
    return null;
  }

  if (!isVisible) {
    return (
      <GridRootPlaceholder
        ref={placeholderRef}
        className={clsx(gridClasses.rootPlaceholder, className)}
        ownerState={ownerState}
        sx={other.sx}
        style={other.style}
        aria-busy="true"
      />
    );
  }

  return (
    <GridRootStyles
      className={clsx(
        classes.root,
        className,
        cssVariables.className,
        sidePanel && gridClasses.withSidePanel,
      )}
      ownerState={ownerState}
      {...other}
      ref={handleRef}
    >
      <div className={gridClasses.mainContent} role="none">
        <GridHeader />
        <GridBody>{children}</GridBody>
        <GridFooterPlaceholder />
      </div>
      {sidePanel}
      <GridLiveRegion />
      {cssVariables.tag}
    </GridRootStyles>
  );
});

GridRoot.propTypes /* remove-proptypes */ = {
  // ----------------------------- Warning --------------------------------
  // | These PropTypes are generated from the TypeScript type definitions |
  // | To update them edit the TypeScript types and run "pnpm proptypes"  |
  // ----------------------------------------------------------------------
  sidePanel: PropTypes.node,
  /**
   * The system prop that allows defining system overrides as well as additional CSS styles.
   */
  sx: PropTypes.oneOfType([
    PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.func, PropTypes.object, PropTypes.bool])),
    PropTypes.func,
    PropTypes.object,
  ]),
} as any;

const MemoizedGridRoot = fastMemo(GridRoot);
export { MemoizedGridRoot as GridRoot };
