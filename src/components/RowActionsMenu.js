import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const MENU_MIN_WIDTH = 188;
const VIEWPORT_PAD = 10;

const isDangerAction = (action) =>
    Boolean(action.danger) ||
    (typeof action.className === 'string' && /(delete|danger|remove)/i.test(action.className));

/**
 * Compact kebab (`⋮`) button that opens a floating, viewport-aware popup menu of row actions.
 * Rendered via a portal to document.body so `.table-scroll` overflow never clips the dropdown.
 */
export function RowActionsMenu({ actions, item, ariaLabel = 'Row actions' }) {
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState({ top: 0, left: 0, ready: false });
    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    const items = (typeof actions === 'function' ? actions(item) : actions || []).filter(Boolean);

    useLayoutEffect(() => {
        if (!open || !triggerRef.current) return;
        const rect = triggerRef.current.getBoundingClientRect();
        const menuEl = menuRef.current;
        const menuWidth = menuEl ? Math.max(menuEl.offsetWidth, MENU_MIN_WIDTH) : MENU_MIN_WIDTH;
        const menuHeight = menuEl ? menuEl.offsetHeight : items.length * 36 + 16;

        let left = rect.right - menuWidth;
        if (left < VIEWPORT_PAD) left = Math.min(rect.left, window.innerWidth - menuWidth - VIEWPORT_PAD);
        if (left + menuWidth > window.innerWidth - VIEWPORT_PAD) {
            left = Math.max(VIEWPORT_PAD, window.innerWidth - menuWidth - VIEWPORT_PAD);
        }

        const spaceBelow = window.innerHeight - rect.bottom;
        let top = rect.bottom + 4;
        if (spaceBelow < menuHeight + VIEWPORT_PAD && rect.top > menuHeight + VIEWPORT_PAD) {
            top = rect.top - menuHeight - 4;
        }
        top = Math.max(VIEWPORT_PAD, Math.min(top, window.innerHeight - menuHeight - VIEWPORT_PAD));
        setPos({ top, left, ready: true });
    }, [open, items.length]);

    useEffect(() => {
        if (!open) return undefined;
        const onPointerDown = (event) => {
            if (triggerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
            setOpen(false);
        };
        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                setOpen(false);
                triggerRef.current?.focus();
            }
        };
        const onCloseOnScroll = () => setOpen(false);

        document.addEventListener('mousedown', onPointerDown, true);
        document.addEventListener('keydown', onKeyDown);
        window.addEventListener('scroll', onCloseOnScroll, true);
        window.addEventListener('resize', onCloseOnScroll);
        return () => {
            document.removeEventListener('mousedown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('scroll', onCloseOnScroll, true);
            window.removeEventListener('resize', onCloseOnScroll);
        };
    }, [open]);

    if (!items.length) return null;

    const regular = items.filter((action) => !isDangerAction(action));
    const dangerous = items.filter(isDangerAction);

    const renderOption = (action) => (
        <button
            key={action.label}
            type="button"
            role="menuitem"
            className={`row-actions-menu__item${isDangerAction(action) ? ' is-danger' : ''}`}
            disabled={action.disabled}
            title={action.title || (action.disabled ? 'Unavailable' : undefined)}
            onClick={(event) => {
                event.stopPropagation();
                if (action.disabled) return;
                setOpen(false);
                action.onClick(item);
            }}
        >
            {action.icon && <i className={`fas ${action.icon} row-actions-menu__icon`} aria-hidden="true" />}
            <span className="row-actions-menu__label">{action.label}</span>
            {action.disabled && action.title && (
                <i className="fas fa-lock row-actions-menu__lock" aria-hidden="true" />
            )}
        </button>
    );

    const menuNode = open ? (
        <div
            ref={menuRef}
            role="menu"
            className="row-actions-menu__popover"
            style={{
                top: `${pos.top}px`,
                left: `${pos.left}px`,
                visibility: pos.ready ? 'visible' : 'hidden',
            }}
            onClick={(event) => event.stopPropagation()}
        >
            {regular.map(renderOption)}
            {regular.length > 0 && dangerous.length > 0 && <div className="row-actions-menu__divider" role="separator" />}
            {dangerous.map(renderOption)}
        </div>
    ) : null;

    return (
        <div className="row-actions-menu" onClick={(event) => event.stopPropagation()}>
            <button
                ref={triggerRef}
                type="button"
                className={`row-actions-menu__trigger${open ? ' is-open' : ''}`}
                aria-label={ariaLabel}
                aria-haspopup="menu"
                aria-expanded={open}
                title={ariaLabel}
                onClick={(event) => {
                    event.stopPropagation();
                    setOpen((prev) => !prev);
                }}
            >
                <i className="fas fa-ellipsis-vertical" aria-hidden="true" />
            </button>
            {menuNode && typeof document !== 'undefined' ? createPortal(menuNode, document.body) : menuNode}
        </div>
    );
}

export default RowActionsMenu;
