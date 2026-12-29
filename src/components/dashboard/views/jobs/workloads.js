// What every form that submits work (a job, a pipeline, a sweep) needs: the workloads the backend
// has, a picker for one, and selects of the user's objects for params that name one.
import React, { useEffect, useState } from 'react';
import { MAX_PAGE_LIMIT, aiModels, datasets, jobs, models3d, renders } from '../../../../services';
import { Field } from '../../../forms/Field';
import { errorText } from '../../../ui';

const datasetChoice = {
    service: datasets,
    usable: datasets.isSealed, // jobs take only sealed datasets
    label: (dataset) => `${dataset.name} (${dataset.file_count} files, #${dataset.id})`,
};

const aiModelChoice = {
    service: aiModels,
    label: (model) => `${model.name} (#${model.id})`,
};

/**
 * Parameters that name an object the user has: offered as a select of those objects.
 * param name -> where to load them, which ones fit (default: all) and how to label one.
 */
const CHOICE_SOURCES = {
    model_id: { service: models3d, label: (model) => `${model.name} v${model.version} (.${model.extension})` },
    render_id: { service: renders, label: (render) => `${render.name} (#${render.id})` },
    ai_model_id: aiModelChoice,
    base_ai_model_id: aiModelChoice,
    draft_ai_model_id: aiModelChoice,
    controlnet_model_id: aiModelChoice,
    dataset_id: datasetChoice,
    background_dataset_id: datasetChoice,
    code_dataset_id: datasetChoice,
    data_dataset_id: datasetChoice,
    input_dataset_id: datasetChoice,
};

const schemaProperties = (workload) => Object.keys(workload.params_schema?.properties || {});

/** { param: [{ value, label }] } for the CHOICE_SOURCES params the given workloads use. */
export function useChoices(workloads) {
    const [choices, setChoices] = useState({});
    useEffect(() => {
        const used = new Set((workloads || []).flatMap(schemaProperties));
        const sources = Object.entries(CHOICE_SOURCES).filter(([param]) => used.has(param));
        // A select with no options until they load, never a number input that turns into a select.
        setChoices((current) => ({ ...Object.fromEntries(sources.map(([param]) => [param, []])), ...current }));
        sources.forEach(([param, { service, label, usable = () => true }]) =>
            service
                .list({ page: 1, limit: MAX_PAGE_LIMIT })
                .then((page) =>
                    page.items.filter(usable).map((item) => ({ value: String(item.id), label: label(item) })),
                )
                .catch(() => [])
                .then((options) => setChoices((current) => ({ ...current, [param]: options }))),
        );
    }, [workloads]);
    return choices;
}

/** GET /workloads once: { workloads (null while loading), error, selected, select }. */
export function useWorkloads(initial = '') {
    const [workloads, setWorkloads] = useState(null);
    const [error, setError] = useState(null);
    const [selected, select] = useState(initial);

    useEffect(() => {
        jobs.workloads()
            .then((list) => {
                setWorkloads(list);
                if (list.length === 1) select(list[0].name);
            })
            .catch((err) => setError(errorText(err)));
    }, []);

    const workload = workloads?.find((item) => item.name === selected);
    return { workloads, error, selected, select, workload };
}

/** The workload select (shown when there is more than one). */
export function WorkloadPicker({ workloads, selected, select }) {
    if (workloads.length < 2) return null;
    return (
        <div className="form">
            <Field
                name="workload"
                label="WORKLOAD"
                type="select"
                value={selected}
                onChange={select}
                options={[{ value: '', label: '-- choose --' }, ...workloads.map((w) => ({ value: w.name, label: w.name }))]}
            />
        </div>
    );
}
