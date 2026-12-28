import { t } from '../i18n/index.ts';
import { Choice } from '../ui/controls.tsx';
import { Splitter } from '../ui/Splitter.tsx';
import { CodePane } from './CodePane.tsx';
import { Drawer } from './Drawer.tsx';
import { useIde } from './ideStore.ts';
import { TestBench } from './TestBench.tsx';

/** Code on the left, the test bench on the right. A narrow window shows one of them at a time. */
export const Ide = () => {
  const { codeWidth, drawerHeight, side } = useIde();
  return (
    <div className="@container flex h-full flex-col">
      <div className="flex shrink-0 justify-center border-b border-ink-700 bg-ink-950 p-1.5 @5xl:hidden">
        <Choice label={t('Visible half')} hideLabel value={side} options={[{ value: 'code', label: t('Program') }, { value: 'bench', label: t('Test bench') }]} onChange={(v) => useIde.setState({ side: v })} />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className={`flex min-w-0 flex-col @max-5xl:!w-full ${side === 'code' ? '' : '@max-5xl:hidden'}`} style={{ width: `${codeWidth * 100}%` }}>
          <div className="min-h-0" style={{ height: `${(1 - drawerHeight) * 100}%` }}><CodePane /></div>
          <Splitter label={t('Height of the editor')} axis="y" value={1 - drawerHeight} min={0.35} max={0.88} stops={[0.55, 0.72, 0.85]} onChange={(v) => useIde.setState({ drawerHeight: 1 - v })} />
          <div className="min-h-0 flex-1"><Drawer /></div>
        </div>
        <Splitter label={t('Width of the code')} axis="x" value={codeWidth} min={0.35} max={0.72} stops={[0.45, 0.56, 0.68]} className="@max-5xl:hidden" onChange={(v) => useIde.setState({ codeWidth: v })} />
        <div className={`min-w-0 flex-1 ${side === 'bench' ? '' : '@max-5xl:hidden'}`}><TestBench /></div>
      </div>
    </div>
  );
};
