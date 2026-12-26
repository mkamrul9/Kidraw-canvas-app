'use client';

import type { ReactNode } from 'react';
import { AlignCenter, AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignLeft, AlignRight, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter, ArrowDown, ArrowDownToLine, ArrowUp, ArrowUpRight, ArrowUpToLine, Bold, Circle, Code2, Copy, Diamond, Group, Hexagon, Italic, Link as LinkIcon, Lock, Minus, MoreHorizontal, Pipette, SlidersHorizontal, Sparkles, Square, Star, Strikethrough, Trash2, Triangle, Type, Underline, Ungroup, Unlock } from 'lucide-react';
import { toast } from 'sonner';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { ERASER_SIZES, PEN_SIZES, STICKY_COLORS } from '@/features/canvas/constants';
import { exportToReactCode } from '@/features/canvas/lib/exportReact';
import { exportToMermaid } from '@/features/canvas/lib/exportMermaid';
import type { Layer, LayerType, ShapeType } from '@/features/canvas/types';
import { ToolButton } from '@/shared/components/ToolButton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/components/ui/popover';
import { DEFAULT_COLORS } from '@/shared/constants';
import { safeUrl } from '@/shared/lib/safe-url';
import { cn } from '@/shared/lib/utils';

const SHAPES: { type: ShapeType; label: string; icon: typeof Square }[] = [
    { type: 'rectangle', label: 'Rectangle', icon: Square },
    { type: 'ellipse', label: 'Ellipse', icon: Circle },
    { type: 'diamond', label: 'Diamond', icon: Diamond },
    { type: 'triangle', label: 'Triangle', icon: Triangle },
    { type: 'hexagon', label: 'Hexagon', icon: Hexagon },
    { type: 'star', label: 'Star', icon: Star },
    { type: 'arrow', label: 'Arrow', icon: ArrowUpRight },
    { type: 'straight-line', label: 'Line', icon: Minus },
];
const FONTS = [
    { label: 'Sans', value: 'sans-serif' },
    { label: 'Serif', value: 'Georgia, serif' },
    { label: 'Mono', value: 'monospace' },
    { label: 'Hand', value: "'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', cursive" },
];
const ALIGNMENTS = [
    { type: 'left', label: 'Align left', icon: AlignStartVertical },
    { type: 'center', label: 'Align center', icon: AlignCenterVertical },
    { type: 'right', label: 'Align right', icon: AlignEndVertical },
    { type: 'distribute-h', label: 'Space evenly across', icon: AlignHorizontalDistributeCenter },
    { type: 'top', label: 'Align top', icon: AlignStartHorizontal },
    { type: 'middle', label: 'Align middle', icon: AlignCenterHorizontal },
    { type: 'bottom', label: 'Align bottom', icon: AlignEndHorizontal },
    { type: 'distribute-v', label: 'Space evenly down', icon: AlignVerticalDistributeCenter },
] as const;

const GEOMETRIC: LayerType[] = ['rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star'];
const LINES: LayerType[] = ['arrow', 'straight-line'];
const STROKES: LayerType[] = ['pen', 'pencil'];
const COLORABLE: LayerType[] = [...GEOMETRIC, ...LINES, ...STROKES, 'text', 'sticky'];

const Divider = () => <div className="mx-1 h-5 w-px shrink-0 bg-border" />;

function Choice({ label, active, onClick, children }: { label?: string; active: boolean; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                'flex h-8 min-w-8 flex-1 shrink-0 items-center justify-center rounded-md px-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-4',
                active && 'bg-primary/10 text-primary hover:text-primary dark:bg-primary/20'
            )}
        >
            {children}
        </button>
    );
}

function Row({ label, value, children }: { label: string; value?: string; children: ReactNode }) {
    return (
        <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-muted-foreground"><span>{label}</span><span>{value}</span></div>
            {children}
        </div>
    );
}

function Slider({ label, value, format = String, onCommit, onChange, ...range }: {
    label: string; value: number; min: number; max: number; step: number; format?: (value: number) => string;
    onChange: (value: number) => void; onCommit: () => void;
}) {
    return (
        <Row label={label} value={format(value)}>
            <input
                type="range"
                aria-label={label}
                value={value}
                onChange={(event) => onChange(Number(event.target.value))}
                onPointerUp={onCommit}
                onKeyUp={onCommit}
                className="w-full accent-primary"
                {...range}
            />
        </Row>
    );
}

function SizeDots({ sizes, value, onChange, label }: { sizes: readonly number[]; value: number; onChange: (size: number) => void; label: string }) {
    return sizes.map((size, index) => (
        <Choice key={size} label={`${label} ${['small', 'medium', 'large'][index]}`} active={value === size} onClick={() => onChange(size)}>
            <span className="rounded-full bg-current" style={{ width: 5 + index * 5, height: 5 + index * 5 }} />
        </Choice>
    ));
}

/** Only what applies to the current tool or selection, shown just above the toolbar. */
export default function PropertiesPanel() {
    const store = useCanvasStore();
    const { activeTool, layers, selectedLayerIds, updateLayer, saveHistory, isReadOnly, isLocked } = store;
    if (isReadOnly || isLocked) return null;

    const isSelecting = activeTool === 'select' || activeTool === 'lasso';
    const selected = isSelecting && selectedLayerIds.length ? layers.filter((layer) => selectedLayerIds.includes(layer.id)) : [];
    const first = selected[0] as Layer | undefined;
    const isErasing = activeTool === 'eraser' || activeTool === 'object-eraser';
    const isDrawing = activeTool === 'pen' || activeTool === 'pencil';
    if (!first && !isDrawing && !isErasing && !['shape', 'text', 'sticky'].includes(activeTool)) return null;

    const patch = (attributes: Partial<Layer>, save = true) => {
        selected.forEach((layer) => updateLayer(layer.id, attributes));
        if (save) saveHistory();
    };
    const every = (types: LayerType[]) => selected.length > 0 && selected.every((layer) => types.includes(layer.type));
    const some = (types: LayerType[]) => selected.some((layer) => types.includes(layer.type));

    const isSticky = first ? every(['sticky']) : activeTool === 'sticky';
    const isText = first ? every(['text', 'sticky', ...GEOMETRIC]) && some(['text', 'sticky']) : activeTool === 'text';
    const showColor = first ? some(COLORABLE) : !isErasing;
    const showStyle = first ? !every(['group']) : isDrawing || activeTool === 'shape';
    const hasLine = first ? some([...LINES, ...STROKES, ...GEOMETRIC]) : true;
    const color = first ? first.stroke && STROKES.includes(first.type) ? first.stroke : first.fill : store.activeColor;
    const palette = [...new Set(isSticky ? STICKY_COLORS : [...store.customColors, ...DEFAULT_COLORS])];
    const dash = (first ? first.dashPattern : store.activeDashPattern) ?? [];
    const opacity = first ? first.opacity ?? 1 : store.activeOpacity;
    const isSketch = first?.isSketch ?? store.isSketchMode;
    const allLocked = selected.length > 0 && selected.every((layer) => layer.isLocked);

    const setColor = (value: string) => {
        store.setActiveColor(value);
        // The store only recolors the outline of pen strokes; pencil strokes need it too.
        const pencils = selected.filter((layer) => layer.type === 'pencil');
        pencils.forEach((layer) => updateLayer(layer.id, { stroke: value }));
        if (pencils.length) saveHistory();
    };
    const setPenSize = (size: number) => {
        store.setPenSize(size);
        if (first) patch({ penSize: size });
    };
    const reorder = (action: (id: string) => void) => selectedLayerIds.forEach(action);
    const addLink = () => {
        const answer = window.prompt('Web address to open from this item. Leave empty to remove it.', first?.link ?? '');
        if (answer === null) return;
        const link = answer.trim() ? safeUrl(answer) : undefined;
        if (link === null) toast.error('That does not look like a web address.');
        else patch({ link });
    };

    return (
        <div
            role="toolbar"
            aria-label={first ? 'Selection options' : 'Tool options'}
            className="pointer-events-auto flex max-w-full animate-in fade-in slide-in-from-bottom-2 duration-200 ease-out items-center overflow-x-auto rounded-xl border bg-popover p-1 shadow-md [scrollbar-width:none]"
        >
            {activeTool === 'shape' && !first && (
                <>
                    {SHAPES.map(({ type, label, icon: Icon }) => (
                        <Choice key={type} label={label} active={store.activeShape === type} onClick={() => store.setActiveShape(type)}><Icon /></Choice>
                    ))}
                    <Divider />
                </>
            )}

            {isErasing && (
                <>
                    <Choice active={activeTool === 'eraser'} onClick={() => store.setActiveEraserType('eraser')}>Rub out</Choice>
                    <Choice active={activeTool === 'object-eraser'} onClick={() => store.setActiveEraserType('object-eraser')}>Whole item</Choice>
                    {activeTool === 'eraser' && <><Divider /><SizeDots label="Eraser" sizes={ERASER_SIZES} value={store.eraserSize} onChange={store.setEraserSize} /></>}
                </>
            )}

            {(isDrawing || (first && every([...STROKES, ...LINES]))) && (
                <>
                    <SizeDots label="Line" sizes={PEN_SIZES} value={first ? first.penSize ?? 4 : store.penSize} onChange={setPenSize} />
                    <Divider />
                </>
            )}

            {showColor && (
                <Popover>
                    <PopoverTrigger asChild>
                        <ToolButton size="sm" label="Color" className="shrink-0"
                            icon={<span className="size-5 rounded-full border shadow-inner" style={{ backgroundColor: color }} />} />
                    </PopoverTrigger>
                    <PopoverContent side="top" className="w-auto">
                        <div className="grid grid-cols-5 gap-2">
                            {palette.map((value) => (
                                <button key={value} type="button" aria-label={`Color ${value}`} aria-pressed={color === value} onClick={() => setColor(value)}
                                    className={cn('size-7 rounded-full border shadow-inner transition-transform hover:scale-110', color === value && 'ring-2 ring-primary ring-offset-2 ring-offset-popover')}
                                    style={{ backgroundColor: value }} />
                            ))}
                            <label title="Pick any color" className="flex size-7 cursor-pointer items-center justify-center rounded-full border border-dashed text-muted-foreground hover:text-foreground">
                                <Pipette className="size-3.5" />
                                <input type="color" aria-label="Pick any color" className="sr-only" value={/^#[0-9a-f]{6}$/i.test(color) ? color : '#000000'}
                                    onChange={(event) => setColor(event.target.value)} onBlur={(event) => store.addCustomColor(event.target.value)} />
                            </label>
                        </div>
                    </PopoverContent>
                </Popover>
            )}

            {isText && (
                <Popover>
                    <PopoverTrigger asChild><ToolButton size="sm" icon={<Type />} label="Text style" className="shrink-0" /></PopoverTrigger>
                    <PopoverContent side="top" className="space-y-3">
                        <Row label="Font">
                            <div className="flex rounded-lg bg-muted p-0.5">
                                {FONTS.map(({ label, value }) => (
                                    <Choice key={value} active={(first?.fontFamily ?? store.activeFontFamily) === value} onClick={() => store.setActiveFontFamily(value)}>
                                        <span style={{ fontFamily: value }}>{label}</span>
                                    </Choice>
                                ))}
                            </div>
                        </Row>
                        {first && (
                            <>
                                <div className="flex rounded-lg bg-muted p-0.5">
                                    <Choice label="Bold" active={first.fontWeight === 'bold'} onClick={() => patch({ fontWeight: first.fontWeight === 'bold' ? 'normal' : 'bold' })}><Bold /></Choice>
                                    <Choice label="Italic" active={first.fontStyle === 'italic'} onClick={() => patch({ fontStyle: first.fontStyle === 'italic' ? 'normal' : 'italic' })}><Italic /></Choice>
                                    <Choice label="Underline" active={first.textDecoration === 'underline'} onClick={() => patch({ textDecoration: first.textDecoration === 'underline' ? 'none' : 'underline' })}><Underline /></Choice>
                                    <Choice label="Strikethrough" active={first.textDecoration === 'linethrough'} onClick={() => patch({ textDecoration: first.textDecoration === 'linethrough' ? 'none' : 'linethrough' })}><Strikethrough /></Choice>
                                </div>
                                {every(['text']) && (
                                    <>
                                        <div className="flex rounded-lg bg-muted p-0.5">
                                            <Choice label="Align left" active={(first.textAlign ?? 'left') === 'left'} onClick={() => patch({ textAlign: 'left' })}><AlignLeft /></Choice>
                                            <Choice label="Align center" active={first.textAlign === 'center'} onClick={() => patch({ textAlign: 'center' })}><AlignCenter /></Choice>
                                            <Choice label="Align right" active={first.textAlign === 'right'} onClick={() => patch({ textAlign: 'right' })}><AlignRight /></Choice>
                                        </div>
                                        <Slider label="Size" min={10} max={120} step={1} value={first.fontSize ?? 24} onChange={(fontSize) => patch({ fontSize }, false)} onCommit={saveHistory} />
                                    </>
                                )}
                            </>
                        )}
                    </PopoverContent>
                </Popover>
            )}

            {showStyle && (
                <Popover>
                    <PopoverTrigger asChild><ToolButton size="sm" icon={<SlidersHorizontal />} label="Style" className="shrink-0" /></PopoverTrigger>
                    <PopoverContent side="top" className="space-y-3">
                        {isDrawing && (
                            <Row label="Pen">
                                <div className="flex rounded-lg bg-muted p-0.5">
                                    <Choice active={activeTool === 'pen'} onClick={() => store.setActiveTool('pen')}>Smooth</Choice>
                                    <Choice active={activeTool === 'pencil'} onClick={() => store.setActiveTool('pencil')}>Raw</Choice>
                                </div>
                            </Row>
                        )}
                        {first && every(['arrow']) && (
                            <Row label="Arrow path">
                                <div className="flex rounded-lg bg-muted p-0.5">
                                    {(['orthogonal', 'curved', 'straight'] as const).map((style) => (
                                        <Choice key={style} active={(first.connectorStyle ?? 'orthogonal') === style} onClick={() => patch({ connectorStyle: style })}>
                                            {{ orthogonal: 'Elbow', curved: 'Curved', straight: 'Straight' }[style]}
                                        </Choice>
                                    ))}
                                </div>
                            </Row>
                        )}
                        {hasLine && (
                            <Row label="Line">
                                <div className="flex rounded-lg bg-muted p-0.5">
                                    <Choice active={dash.length === 0} onClick={() => store.setActiveDashPattern([])}>Solid</Choice>
                                    <Choice active={dash[0] === 15} onClick={() => store.setActiveDashPattern([15, 10])}>Dashed</Choice>
                                    <Choice active={dash[0] === 2} onClick={() => store.setActiveDashPattern([2, 8])}>Dotted</Choice>
                                </div>
                            </Row>
                        )}
                        <Slider label="Opacity" min={0.1} max={1} step={0.05} value={opacity} format={(value) => `${Math.round(value * 100)}%`}
                            onChange={(value) => (first ? patch({ opacity: value }, false) : store.setOpacity(value))} onCommit={() => { if (first) saveHistory(); }} />
                        {first && every(['rectangle']) && (
                            <Slider label="Round corners" min={0} max={100} step={2} value={first.cornerRadius ?? 4} onChange={(cornerRadius) => patch({ cornerRadius }, false)} onCommit={saveHistory} />
                        )}
                        {hasLine && (
                            <div className="flex gap-1 rounded-lg bg-muted p-0.5">
                                <Choice active={isSketch} onClick={() => (first ? patch({ isSketch: !isSketch }) : store.toggleSketchMode())}>Hand-drawn look</Choice>
                                {first && <Choice active={Boolean(first.hasShadow)} onClick={() => patch({ hasShadow: !first.hasShadow })}>Shadow</Choice>}
                            </div>
                        )}
                        {hasLine && isSketch && (
                            <Slider label="Roughness" min={0} max={5} step={0.5} value={first?.roughness ?? store.activeRoughness}
                                onChange={(roughness) => (first ? patch({ roughness }, false) : store.setActiveRoughness(roughness))} onCommit={() => { if (first) saveHistory(); }} />
                        )}
                    </PopoverContent>
                </Popover>
            )}

            {first && (
                <>
                    <Divider />
                    {selected.length > 1 && (
                        <>
                            <Popover>
                                <PopoverTrigger asChild><ToolButton size="sm" icon={<AlignStartVertical />} label="Align" className="shrink-0" /></PopoverTrigger>
                                <PopoverContent side="top" className="w-auto">
                                    <div className="grid grid-cols-4 gap-1">
                                        {ALIGNMENTS.map(({ type, label, icon: Icon }) => (
                                            <Choice key={type} label={label} active={false} onClick={() => store.alignSelectedLayers(type)}><Icon /></Choice>
                                        ))}
                                    </div>
                                </PopoverContent>
                            </Popover>
                            <ToolButton size="sm" icon={<Group />} label="Group" shortcut="Ctrl G" className="shrink-0" onClick={() => store.groupLayers(selectedLayerIds)} />
                        </>
                    )}
                    {selected.length === 1 && first.type === 'group' && (
                        <ToolButton size="sm" icon={<Ungroup />} label="Ungroup" shortcut="Ctrl Shift G" className="shrink-0" onClick={() => store.ungroupLayers(first.id)} />
                    )}
                    {allLocked && <ToolButton size="sm" icon={<Unlock />} label="Unlock" className="shrink-0" onClick={() => patch({ isLocked: false })} />}
                    <ToolButton size="sm" icon={<Copy />} label="Duplicate" shortcut="Ctrl D" className="shrink-0" onClick={() => store.duplicateLayers(selectedLayerIds)} />
                    <ToolButton size="sm" icon={<Trash2 />} label="Delete" shortcut="Del" disabled={allLocked} className="shrink-0 hover:text-destructive" onClick={() => store.deleteLayers(selectedLayerIds)} />
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild><ToolButton size="sm" icon={<MoreHorizontal />} label="More" className="shrink-0" /></DropdownMenuTrigger>
                        <DropdownMenuContent side="top" align="end" sideOffset={10} className="z-[120] w-52">
                            <DropdownMenuItem onSelect={() => reorder(store.bringToFront)}><ArrowUpToLine /> Bring to front</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => reorder(store.bringForward)}><ArrowUp /> Bring forward</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => reorder(store.sendBackward)}><ArrowDown /> Send backward</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => reorder(store.sendToBack)}><ArrowDownToLine /> Send to back</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => patch({ isLocked: !allLocked })}>{allLocked ? <Unlock /> : <Lock />} {allLocked ? 'Unlock' : 'Lock in place'}</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setTimeout(addLink)}><LinkIcon /> {first.link ? 'Edit link' : 'Add link'}</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {some(STROKES) && <DropdownMenuItem onSelect={() => window.dispatchEvent(new Event('ai-clean-sketch'))}><Sparkles /> Tidy sketch with AI</DropdownMenuItem>}
                            <DropdownMenuItem onSelect={() => store.setExportCodeContent(exportToMermaid(selected), 'mermaid')}><Code2 /> Copy as Mermaid</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => store.setExportCodeContent(exportToReactCode(selected))}><Code2 /> Copy as React code</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </>
            )}
        </div>
    );
}
