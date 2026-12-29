import React, { useCallback, useEffect, useRef, useState } from 'react';

const SUPPORTED_EXTENSIONS = new Set(['glb', 'gltf', 'obj', 'stl', 'ply']);

function collectStats(root) {
    let meshes = 0;
    let vertices = 0;
    let triangles = 0;
    root.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry) return;
        meshes += 1;
        const pos = obj.geometry.attributes?.position;
        if (pos) vertices += pos.count;
        if (obj.geometry.index) triangles += Math.floor(obj.geometry.index.count / 3);
        else if (pos) triangles += Math.floor(pos.count / 3);
    });
    return { meshes, vertices, triangles };
}

function setWireframe(root, enabled) {
    root.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((mat) => {
            if ('wireframe' in mat) mat.wireframe = enabled;
        });
    });
}

function disposeObject(root) {
    if (!root) return;
    root.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
        if (obj.material) {
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            mats.forEach((mat) => {
                Object.values(mat).forEach((val) => {
                    if (val && typeof val === 'object' && 'isTexture' in val && val.isTexture) val.dispose();
                });
                mat.dispose?.();
            });
        }
    });
}

async function parseModel(THREE, ext, buffer) {
    if (ext === 'glb' || ext === 'gltf') {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const loader = new GLTFLoader();
        return new Promise((resolve, reject) => {
            const input = ext === 'gltf' ? new TextDecoder().decode(buffer) : buffer;
            loader.parse(input, '', (gltf) => resolve(gltf.scene || gltf.scenes?.[0]), reject);
        });
    }
    if (ext === 'obj') {
        const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
        const group = new OBJLoader().parse(new TextDecoder().decode(buffer));
        const fallback = new THREE.MeshStandardMaterial({ color: 0xb8c7d9, roughness: 0.45, metalness: 0.15 });
        group.traverse((obj) => {
            if (obj.isMesh && !obj.material) obj.material = fallback;
        });
        return group;
    }
    if (ext === 'stl') {
        const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
        const geometry = new STLLoader().parse(buffer);
        geometry.computeVertexNormals();
        return new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({ color: 0xb8c7d9, roughness: 0.4, metalness: 0.2 }),
        );
    }
    if (ext === 'ply') {
        const { PLYLoader } = await import('three/examples/jsm/loaders/PLYLoader.js');
        const geometry = new PLYLoader().parse(buffer);
        geometry.computeVertexNormals();
        const hasColors = Boolean(geometry.attributes?.color);
        return new THREE.Mesh(
            geometry,
            new THREE.MeshStandardMaterial({
                color: hasColors ? 0xffffff : 0xb8c7d9,
                vertexColors: hasColors,
                roughness: 0.45,
                metalness: 0.15,
            }),
        );
    }
    throw new Error(`Unsupported browser 3D format: .${ext}`);
}

/**
 * Interactive WebGL 3D model viewer powered by Three.js (SSR-safe via lazy dynamic import).
 * Supports .glb, .gltf, .obj, .stl, .ply natively; for .blend scenes displays the exported
 * preview.glb or offers a 1-click preview export trigger.
 */
export function ThreeDViewer({
    url,
    extension,
    modelName = '3D Model',
    isBlend = false,
    canGeneratePreview = false,
    previewDisabledReason = '',
    generatingPreview = false,
    onGeneratePreview = null,
}) {
    const containerRef = useRef(null);
    const canvasHostRef = useRef(null);
    const sceneRefs = useRef({ root: null, grid: null, controls: null, camera: null, defaultCam: null });
    const [status, setStatus] = useState('idle'); // idle | loading | ready | error
    const [errorMsg, setErrorMsg] = useState('');
    const [stats, setStats] = useState(null);
    const [wireframe, setWireframeState] = useState(false);
    const [showGrid, setShowGrid] = useState(true);
    const [autoRotate, setAutoRotate] = useState(true);
    const [isFullscreen, setIsFullscreen] = useState(false);

    const ext = (extension || '').toLowerCase().replace(/^\./, '');
    const canRender = Boolean(url && SUPPORTED_EXTENSIONS.has(ext));

    const resetCamera = useCallback(() => {
        const { camera, controls, defaultCam } = sceneRefs.current;
        if (!camera || !controls || !defaultCam) return;
        camera.position.copy(defaultCam.pos);
        controls.target.copy(defaultCam.target);
        controls.update();
    }, []);

    useEffect(() => {
        if (sceneRefs.current.root) setWireframe(sceneRefs.current.root, wireframe);
    }, [wireframe]);

    useEffect(() => {
        if (sceneRefs.current.grid) sceneRefs.current.grid.visible = showGrid;
    }, [showGrid]);

    useEffect(() => {
        if (sceneRefs.current.controls) sceneRefs.current.controls.autoRotate = autoRotate;
    }, [autoRotate]);

    useEffect(() => {
        if (!canRender || typeof window === 'undefined') return undefined;
        let cancelled = false;
        let animId = null;
        let renderer = null;
        let resizeObserver = null;
        let loadedRoot = null;
        const host = canvasHostRef.current;
        if (!host) return undefined;

        setStatus('loading');
        setErrorMsg('');
        setStats(null);

        (async () => {
            try {
                const [THREE, { OrbitControls }, response] = await Promise.all([
                    import('three'),
                    import('three/examples/jsm/controls/OrbitControls.js'),
                    fetch(url),
                ]);
                if (!response.ok) throw new Error(`Failed to fetch 3D asset (HTTP ${response.status})`);
                const buffer = await response.arrayBuffer();
                if (cancelled) return;

                const root = await parseModel(THREE, ext, buffer);
                if (cancelled) {
                    disposeObject(root);
                    return;
                }
                loadedRoot = root;

                const width = Math.max(host.clientWidth || 560, 260);
                const height = Math.max(host.clientHeight || 360, 260);

                const scene = new THREE.Scene();
                scene.background = new THREE.Color(0x0b101b);

                const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 2000);
                renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
                renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
                renderer.setSize(width, height);
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                renderer.toneMappingExposure = 1.15;

                host.innerHTML = '';
                host.appendChild(renderer.domElement);

                // Studio lighting
                scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.1));
                const keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
                keyLight.position.set(5, 8, 6);
                scene.add(keyLight);
                const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.7);
                fillLight.position.set(-6, 3, -5);
                scene.add(fillLight);

                // Center and normalize model scale to fit comfortably in a 2.4-unit view box
                const box = new THREE.Box3().setFromObject(root);
                const size = box.getSize(new THREE.Vector3());
                const center = box.getCenter(new THREE.Vector3());
                const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
                const scale = 2.4 / maxDim;
                root.scale.multiplyScalar(scale);
                root.position.sub(center.multiplyScalar(scale));

                const fittedBox = new THREE.Box3().setFromObject(root);
                root.position.y -= fittedBox.min.y; // rest cleanly on the ground grid
                scene.add(root);

                const grid = new THREE.GridHelper(6, 18, 0x334155, 0x1e293b);
                grid.visible = showGrid;
                scene.add(grid);

                const target = new THREE.Vector3(0, (fittedBox.max.y - fittedBox.min.y) * 0.45, 0);
                const camPos = new THREE.Vector3(2.8, 2.0, 3.2);
                camera.position.copy(camPos);

                const controls = new OrbitControls(camera, renderer.domElement);
                controls.enableDamping = true;
                controls.dampingFactor = 0.06;
                controls.autoRotate = autoRotate;
                controls.autoRotateSpeed = 1.2;
                controls.target.copy(target);
                controls.update();

                setWireframe(root, wireframe);
                sceneRefs.current = {
                    root,
                    grid,
                    controls,
                    camera,
                    defaultCam: { pos: camPos.clone(), target: target.clone() },
                };

                setStats({
                    ...collectStats(root),
                    dims: `${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`,
                });
                setStatus('ready');

                resizeObserver = new ResizeObserver(() => {
                    if (!renderer || !host) return;
                    const w = Math.max(host.clientWidth || 560, 260);
                    const h = Math.max(host.clientHeight || 360, 260);
                    camera.aspect = w / h;
                    camera.updateProjectionMatrix();
                    renderer.setSize(w, h);
                });
                resizeObserver.observe(host);

                const animate = () => {
                    if (cancelled) return;
                    animId = window.requestAnimationFrame(animate);
                    controls.update();
                    renderer.render(scene, camera);
                };
                animate();
            } catch (err) {
                if (!cancelled) {
                    setStatus('error');
                    setErrorMsg(err?.message || 'Could not render 3D model in browser.');
                }
            }
        })();

        return () => {
            cancelled = true;
            if (animId != null) window.cancelAnimationFrame(animId);
            resizeObserver?.disconnect();
            sceneRefs.current.controls?.dispose();
            disposeObject(loadedRoot);
            if (renderer) {
                renderer.dispose();
                renderer.domElement?.remove();
            }
            sceneRefs.current = { root: null, grid: null, controls: null, camera: null, defaultCam: null };
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [url, ext, canRender]);

    const toggleFullscreen = () => {
        if (!containerRef.current || typeof document === 'undefined') return;
        if (!document.fullscreenElement) {
            containerRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
        } else {
            document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
        }
    };

    if (!canRender) {
        return (
            <div className="threed-viewer threed-viewer--placeholder">
                <div className="threed-viewer__empty">
                    <i className="fas fa-cube fa-2x" aria-hidden="true" />
                    <h4>{isBlend ? 'Interactive 3D Preview (.blend)' : `Browser 3D preview unavailable (.${ext || 'file'})`}</h4>
                    <p>
                        {isBlend
                            ? 'Browsers cannot open binary .blend files directly. Export a lightweight preview.glb on a Blender worker (~2 s) to inspect and orbit this scene live in 3D.'
                            : 'Interactive WebGL preview supports .glb, .gltf, .obj, .stl, .ply, and .blend (via GLB export).'}
                    </p>
                    {isBlend && onGeneratePreview && (
                        <button
                            type="button"
                            className="update-button"
                            disabled={!canGeneratePreview || generatingPreview}
                            title={!canGeneratePreview ? previewDisabledReason : 'Export preview.glb using an online Blender worker'}
                            onClick={onGeneratePreview}
                        >
                            <i className={`fas ${generatingPreview ? 'fa-spinner fa-spin' : 'fa-wand-magic-sparkles'}`} aria-hidden="true" />{' '}
                            {generatingPreview ? 'Exporting preview.glb...' : 'Generate 3D Preview'}
                        </button>
                    )}
                    {isBlend && !canGeneratePreview && previewDisabledReason && (
                        <small className="threed-viewer__hint">
                            <i className="fas fa-lock" aria-hidden="true" /> {previewDisabledReason}
                        </small>
                    )}
                </div>
            </div>
        );
    }

    return (
        <div ref={containerRef} className={`threed-viewer${isFullscreen ? ' is-fullscreen' : ''}`}>
            <div className="threed-viewer__toolbar">
                <span className="threed-viewer__title">
                    <i className="fas fa-cube" aria-hidden="true" /> {modelName} <small>.{ext}</small>
                </span>
                <div className="threed-viewer__controls">
                    <button
                        type="button"
                        className={`threed-viewer__btn${autoRotate ? ' is-active' : ''}`}
                        onClick={() => setAutoRotate((v) => !v)}
                        title="Toggle auto-rotate"
                    >
                        <i className="fas fa-rotate" aria-hidden="true" /> Rotate
                    </button>
                    <button
                        type="button"
                        className={`threed-viewer__btn${wireframe ? ' is-active' : ''}`}
                        onClick={() => setWireframeState((v) => !v)}
                        title="Toggle wireframe shading"
                    >
                        <i className="fas fa-border-all" aria-hidden="true" /> Wireframe
                    </button>
                    <button
                        type="button"
                        className={`threed-viewer__btn${showGrid ? ' is-active' : ''}`}
                        onClick={() => setShowGrid((v) => !v)}
                        title="Toggle ground grid"
                    >
                        <i className="fas fa-table-cells" aria-hidden="true" /> Grid
                    </button>
                    <button type="button" className="threed-viewer__btn" onClick={resetCamera} title="Reset camera">
                        <i className="fas fa-crosshairs" aria-hidden="true" /> Reset
                    </button>
                    <button type="button" className="threed-viewer__btn" onClick={toggleFullscreen} title="Toggle fullscreen">
                        <i className={`fas ${isFullscreen ? 'fa-compress' : 'fa-expand'}`} aria-hidden="true" />
                    </button>
                </div>
            </div>

            <div className="threed-viewer__stage">
                <div ref={canvasHostRef} className="threed-viewer__canvas-host" />
                {status === 'loading' && (
                    <div className="threed-viewer__overlay">
                        <i className="fas fa-spinner fa-spin" aria-hidden="true" /> Loading 3D geometry...
                    </div>
                )}
                {status === 'error' && (
                    <div className="threed-viewer__overlay is-error">
                        <i className="fas fa-triangle-exclamation" aria-hidden="true" /> {errorMsg}
                    </div>
                )}
            </div>

            <div className="threed-viewer__footer">
                <span>Drag to orbit · Scroll to zoom · Right-drag to pan</span>
                {stats && (
                    <span>
                        {stats.meshes} mesh{stats.meshes === 1 ? '' : 'es'} · {stats.vertices.toLocaleString()} verts ·{' '}
                        {stats.triangles.toLocaleString()} tris
                    </span>
                )}
            </div>
        </div>
    );
}

export default ThreeDViewer;
