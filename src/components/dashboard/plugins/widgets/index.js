// The dashboard components a plugin page may use, by the `type` of its nodes. Keep in sync with
// UiWidget in xgpu-backend (xgpu/plugins/ui.py): the backend rejects any other type.
import React from 'react';
import { Message } from '../../../ui';
import { PluginErrorBoundary } from '../../views/plugins/PluginErrorBoundary';
import PluginFrame from './PluginFrame';
import { Callout, Grid, MarkdownBlock, Stack, Text } from './layout';
import { OperationButton, OperationForm, OperationHistory, OperationResult, OperationTable, Stat } from './operations';

export const WIDGETS = {
    stack: Stack,
    grid: Grid,
    text: Text,
    markdown: MarkdownBlock,
    callout: Callout,
    stat: Stat,
    operation_table: OperationTable,
    operation_result: OperationResult,
    operation_form: OperationForm,
    operation_button: OperationButton,
    operation_history: OperationHistory,
};

/** One node of a page and its children; a failing widget shows an error instead of the page dying. */
export function PluginNode({ node }) {
    // The stack's children remain usable on older hosts and if the frame cannot start.
    const Widget = node?.type === 'stack' && node.props?.frame ? PluginFrame : WIDGETS[node?.type];
    if (!Widget) {
        return <Message type="warning">This dashboard cannot show “{String(node?.type)}” yet: update XGPU to see this part of the plugin.</Message>;
    }
    const children = (node.children || []).map((child, index) => <PluginNode key={index} node={child} />);
    return (
        <PluginErrorBoundary>
            <Widget props={node.props || {}}>{children}</Widget>
        </PluginErrorBoundary>
    );
}
