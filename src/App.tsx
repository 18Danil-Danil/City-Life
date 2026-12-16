import { useEffect, useMemo, useState } from 'react';
import {
  Activity, Banknote, Building2, BusFront, CalendarDays, Check,
  ChevronDown, CircleHelp, Clock3, Factory, GraduationCap, HeartPulse,
  Home, Landmark, Leaf, Minus, Pause, Play, Plus, Route, Shield,
  ShoppingBag, Trees, Trash2, TrendingUp, Users, Zap, Droplets
} from 'lucide-react';

type Kind = 'empty' | 'road' | 'zone-home' | 'zone-shop' | 'zone-factory' | 'home' | 'shop' | 'factory' | 'park' | 'school' | 'clinic' | 'power' | 'water';
type Tile = { kind: Kind; level: number };
type Tool = Exclude<Kind, 'empty'> | 'bulldoze';
type Stats = { money: number; population: number; happiness: number; day: number };

const W = 24;
const H = 16;
const prices: Record<Tool, number> = {
  road: 120, 'zone-home': 350, 'zone-shop': 450, 'zone-factory': 550, home: 1800, shop: 2600, factory: 4200,
  park: 900, school: 6500, clinic: 7800, power: 9000, water: 7500, bulldoze: 0
};
const names: Record<Tool, string> = {
  road: 'Дорога', 'zone-home': 'Жилая зона', 'zone-shop': 'Торговая зона', 'zone-factory': 'Промышленная зона', home: 'Жилой дом', shop: 'Магазин', factory: 'Предприятие',
  park: 'Парк', school: 'Школа', clinic: 'Поликлиника', power: 'Электростанция',
  water: 'Водозаборная станция', bulldoze: 'Снос'
};
const icons: Record<Tool, typeof Route> = {
  road: Route, 'zone-home': Home, 'zone-shop': ShoppingBag, 'zone-factory': Factory, home: Home, shop: ShoppingBag, factory: Factory,
  park: Trees, school: GraduationCap, clinic: HeartPulse, power: Zap, water: Droplets, bulldoze: Trash2
};
const initialMap: Tile[] = Array.from({ length: W * H }, (_, i) => {
  const x = i % W, y = Math.floor(i / W);
  if (y === 8 && x > 1 && x < 22) return { kind: 'road', level: 1 };
  if (x === 12 && y > 1 && y < 15) return { kind: 'road', level: 1 };
  if ((x === 11 || x === 13) && y === 7) return { kind: 'home', level: 1 };
  if (x === 10 && y === 9) return { kind: 'park', level: 1 };
  return { kind: 'empty', level: 0 };
});

export default function App() {
  const [map, setMap] = useState<Tile[]>(() => { try { const saved = localStorage.getItem('city-life-save-v1'); if (saved) { const data = JSON.parse(saved); if (Array.isArray(data.map) && data.map.length === W * H) return data.map as Tile[]; } } catch {} return initialMap; });
  const [tool, setTool] = useState<Tool>('home');
  const [stats, setStats] = useState<Stats>(() => { try { const saved = localStorage.getItem('city-life-save-v1'); if (saved) { const data = JSON.parse(saved); if (data.stats && typeof data.stats.money === 'number') return data.stats as Stats; } } catch {} return { money: 85000, population: 120, happiness: 72, day: 1 }; });
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [notice, setNotice] = useState('Добро пожаловать! Постройте первые дома рядом с дорогой.');
  const [selected, setSelected] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const counts = useMemo(() => map.reduce((a, t) => {
    if (t.kind !== 'empty' && t.kind !== 'road') a[t.kind] = (a[t.kind] || 0) + 1;
    return a;
  }, {} as Record<string, number>), [map]);
  const levelTotal = (kind: Kind) => map.filter(t => t.kind === kind).reduce((sum, t) => sum + t.level, 0);
  const shopLevels = levelTotal('shop');
  const factoryLevels = levelTotal('factory');
  const powerCapacity = 180 + levelTotal('power') * 500;
  const waterCapacity = 180 + levelTotal('water') * 450;
  const utilityCapacity = Math.min(powerCapacity, waterCapacity);
  const housingCapacity = map.filter(t => t.kind === 'home').reduce((sum, t) => sum + 80 * t.level, 0);
  const capacity = Math.min(housingCapacity, utilityCapacity);
  const connectedHomes = map.filter((t, i) => t.kind === 'home' && neighbors(i).some(n => map[n]?.kind === 'road')).length;
  const employed = Math.min(stats.population, factoryLevels * 55 + shopLevels * 14 + levelTotal('school') * 12 + levelTotal('clinic') * 16);
  const income = Math.round(stats.population * 3.2 + shopLevels * 180 + factoryLevels * 420);
  const expenses = Math.round((map.filter(t => t.kind === 'road').length * 2) + levelTotal('school') * 110 + levelTotal('clinic') * 140 + levelTotal('power') * 220 + levelTotal('water') * 180 + levelTotal('park') * 35);
  const balance = income - expenses;
  const residentialDemand = Math.max(0, Math.min(5, Math.ceil((stats.population + 80 - housingCapacity) / 100)));
  const commercialDemand = Math.max(0, Math.min(5, Math.ceil((stats.population * 0.32 - shopLevels * 14) / 25)));
  const industrialDemand = Math.max(0, Math.min(5, Math.ceil((stats.population * 0.48 - factoryLevels * 55) / 35)));
  const selectedTile = selected === null ? null : map[selected];
  const upgradeCost = selectedTile && selectedTile.kind !== 'empty' && selectedTile.kind !== 'road' && !selectedTile.kind.startsWith('zone-') ? 1200 * selectedTile.level : 0;

  useEffect(() => {
    try { localStorage.setItem('city-life-save-v1', JSON.stringify({ map, stats })); } catch { setNotice('Не удалось сохранить город в памяти браузера.'); }
  }, [map, stats]);

  function advanceDay() {
    const nextMap = [...map];
    let treasury = stats.money;
    let homeNeed = residentialDemand;
    let shopNeed = commercialDemand;
    let factoryNeed = industrialDemand;
    let built = 0;
    nextMap.forEach((tile, i) => {
      if (!neighbors(i).some(n => nextMap[n]?.kind === 'road')) return;
      const target = tile.kind === 'zone-home' ? 'home' : tile.kind === 'zone-shop' ? 'shop' : tile.kind === 'zone-factory' ? 'factory' : null;
      if (!target) return;
      const need = target === 'home' ? homeNeed : target === 'shop' ? shopNeed : factoryNeed;
      const cost = prices[target];
      if (need <= 0 || treasury < cost || built >= 3) return;
      if (target === 'home' && housingCapacity + 80 > utilityCapacity) return;
      nextMap[i] = { kind: target, level: 1 };
      treasury -= cost;
      built += 1;
      if (target === 'home') homeNeed -= 1;
      if (target === 'shop') shopNeed -= 1;
      if (target === 'factory') factoryNeed -= 1;
    });
    if (built) setMap(nextMap);
    const connected = nextMap.filter((t, i) => t.kind === 'home' && neighbors(i).some(n => nextMap[n]?.kind === 'road')).length;
    const nextHousing = nextMap.filter(t => t.kind === 'home').reduce((sum, t) => sum + 80 * t.level, 0);
    const nextShopLevels = nextMap.filter(t => t.kind === 'shop').reduce((sum, t) => sum + t.level, 0);
    const nextFactoryLevels = nextMap.filter(t => t.kind === 'factory').reduce((sum, t) => sum + t.level, 0);
    const population = Math.min(connected * 80, Math.min(nextHousing, utilityCapacity), Math.max(0, stats.population + Math.min(connected * 5, 24) - Math.max(0, stats.population - connected * 80) * 0.08));
    const jobs = nextFactoryLevels * 55 + nextShopLevels * 14;
    const happiness = Math.max(20, Math.min(98, stats.happiness + (connected > 0 ? 1 : -2) + (levelTotal('park') > 0 ? 1 : 0) - (population > jobs + 30 ? 2 : 0)));
    const daily = Math.round(population * 3.2 + nextShopLevels * 180 + nextFactoryLevels * 420 - expenses);
    setStats(s => ({ ...s, day: s.day + 1, population: Math.round(population), happiness, money: treasury + daily }));
    setNotice(built ? `Наступил новый день. Автоматически построено объектов: ${built}.` : 'Наступил новый день. Бюджет и население обновлены.');
  }

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(advanceDay, 9000 / speed);
    return () => window.clearInterval(timer);
  }, [running, speed, map, stats, residentialDemand, commercialDemand, industrialDemand, expenses, capacity, shopLevels, factoryLevels]);

  function neighbors(i: number) {
    const x = i % W, y = Math.floor(i / W);
    return [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1].filter(n => n >= 0);
  }
  function place(i: number) {
    const current = map[i];
    if (tool === 'bulldoze') {
      if (current.kind === 'empty') return;
      setMap(old => old.map((t, j) => j === i ? { kind: 'empty', level: 0 } : t));
      setStats(s => ({ ...s, money: s.money + Math.round((prices[current.kind as Tool] || 0) * 0.35) }));
      setNotice('Объект снесён. Часть затрат возвращена в бюджет.');
      setSelected(null);
      return;
    }
    if (current.kind !== 'empty') {
      setSelected(i);
      setNotice('Клетка занята. Выберите свободное место или режим сноса.');
      return;
    }
    const cost = prices[tool];
    if (stats.money < cost) {
      setNotice('Недостаточно средств для строительства.');
      return;
    }
    if (tool !== 'road' && !neighbors(i).some(n => map[n].kind === 'road')) {
      setNotice('Для строительства или зонирования нужен доступ к дороге. Сначала проложите дорогу рядом.');
      return;
    }
    setMap(old => old.map((t, j) => j === i ? { kind: tool, level: 1 } : t));
    setStats(s => ({ ...s, money: s.money - cost }));
    setSelected(i);
    setNotice(`${names[tool]} построен. Стоимость: ${cost.toLocaleString('ru-RU')} ₽.`);
  }
  function upgradeSelected() {
    if (selected === null || !selectedTile || selectedTile.kind === 'empty' || selectedTile.kind === 'road') return;
    if (stats.money < upgradeCost) { setNotice('Недостаточно средств для улучшения здания.'); return; }
    setMap(old => old.map((tile, i) => i === selected ? { ...tile, level: tile.level + 1 } : tile));
    setStats(s => ({ ...s, money: s.money - upgradeCost }));
    setNotice(names[selectedTile.kind as Tool] + ' улучшен до уровня ' + (selectedTile.level + 1) + '.');
  }
  function nextDay() { advanceDay(); }

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Landmark size={21}/></div><div><div className="brand-name">CITY <span>LIFE</span></div><div className="brand-sub">ГОРОД НАЧИНАЕТСЯ С ТЕБЯ</div></div></div>
      <div className="city-title"><span className="live-dot"/><div><strong>Новый город</strong><small>Регион · Центральный округ</small></div></div>
      <div className="top-actions"><div className="day-chip"><CalendarDays size={15}/> День {stats.day}</div><button className="icon-btn" onClick={() => setShowGuide(true)} aria-label="Справка"><CircleHelp size={18}/></button></div>
    </header>

    <main className="dashboard">
      <section className="metrics">
        <Metric icon={Banknote} label="Бюджет города" value={money(stats.money)} sub={`${balance >= 0 ? '+' : ''}${money(balance)} / день`} positive={balance >= 0}/>
        <Metric icon={Users} label="Население" value={stats.population.toLocaleString('ru-RU')} sub={`из ${capacity.toLocaleString('ru-RU')} мест`}/>
        <Metric icon={Activity} label="Уровень счастья" value={stats.happiness + '%'} sub="Индекс благополучия" tone={stats.happiness >= 65 ? 'good' : 'warn'}/>
        <Metric icon={TrendingUp} label="Рабочие места" value={employed.toLocaleString('ru-RU')} sub={`занято ${Math.round(stats.population ? employed / stats.population * 100 : 0)}% жителей`}/>
      </section>

      <div className="workspace">
        <section className="map-panel">
          <div className="panel-heading"><div><div className="eyebrow">ПЛАНИРОВАНИЕ</div><h1>Территория города</h1></div><div className="map-tools"><span className="map-size">24 × 16</span><button className="small-btn" onClick={() => {if(window.confirm('Начать новый город? Текущий город и его бюджет будут сброшены.')) { setMap(initialMap); setStats({money:85000,population:120,happiness:72,day:1}); setSelected(null); setRunning(false); setNotice('Создан новый город.'); }}}>Сбросить карту</button></div></div>
          <div className="map-legend"><span><i className="legend-dot road-dot"/> Дороги</span><span><i className="legend-dot home-dot"/> Жильё</span><span><i className="legend-dot shop-dot"/> Торговля</span><span><i className="legend-dot factory-dot"/> Промышленность</span><span><i className="legend-dot nature-dot"/> Зелёные зоны</span></div>
          <div className="map-wrap"><div className="map-grid" style={{gridTemplateColumns:`repeat(${W}, minmax(0, 1fr))`}}>
            {map.map((tile, i) => <button key={i} onClick={() => place(i)} className={`tile tile-${tile.kind} ${selected === i ? 'selected' : ''}`} title={tile.kind === 'empty' ? 'Свободный участок' : names[tile.kind as Tool]}>
              {tile.kind === 'road' ? <span className="road-mark"/> : tile.kind === 'empty' ? null : <TileIcon kind={tile.kind}/>}
            </button>)}
          </div></div>
          <div className="map-footer"><span><span className="live-dot"/> Карта города</span><span>Свободных участков: {map.filter(t => t.kind === 'empty').length}</span><span>Объектов: {map.filter(t => t.kind !== 'empty').length}</span></div>
        </section>

        <aside className="side-column">
          <section className="panel build-panel">
            <div className="panel-heading compact"><div><div className="eyebrow">ИНСТРУМЕНТЫ</div><h2>Строительство</h2></div><span className="tool-count">12</span></div>
            <div className="tool-list">
              {(['road','zone-home','zone-shop','zone-factory','home','shop','factory','park','school','clinic','power','water'] as Tool[]).map(k => <ToolButton key={k} kind={k} active={tool === k} onClick={() => {setTool(k);setNotice(`Выбран инструмент: ${names[k]}.`);}}/> )}
              <ToolButton kind="bulldoze" active={tool === 'bulldoze'} onClick={() => {setTool('bulldoze');setNotice('Режим сноса: нажмите на объект, который нужно убрать.');}}/>
            </div>
            <div className="tool-info"><div className="tool-info-icon">{(() => {const I = icons[tool]; return <I size={18}/>})()}</div><div><strong>{names[tool]}</strong><small>{tool === 'bulldoze' ? 'Возврат 35% стоимости' : `Стоимость строительства · ${money(prices[tool])}`}</small></div></div>
            {selectedTile && selectedTile.kind !== 'empty' && selectedTile.kind !== 'road' && !selectedTile.kind.startsWith('zone-') && <div className="upgrade-box"><div><strong>{names[selectedTile.kind as Tool]} · уровень {selectedTile.level}</strong><small>Улучшение повышает эффективность здания</small></div><button disabled={stats.money < upgradeCost} onClick={upgradeSelected}>Улучшить · {money(upgradeCost)}</button></div>}
          </section>

          <section className="panel demand-panel">
            <div className="panel-heading compact"><div><div className="eyebrow">РАЗВИТИЕ</div><h2>Спрос на застройку</h2></div><TrendingUp size={18} className="muted-icon"/></div>
            <Demand label="Жильё" value={residentialDemand} color="residential" />
            <Demand label="Торговля" value={commercialDemand} color="commercial" />
            <Demand label="Промышленность" value={industrialDemand} color="industrial" />
            <div className="economy-note">Размеченные участки застраиваются автоматически при переходе на новый день, если есть спрос, дорога и средства.</div>
          </section>

          <section className="panel economy-panel">
            <div className="panel-heading compact"><div><div className="eyebrow">ФИНАНСЫ</div><h2>Экономика</h2></div><Banknote size={19} className="muted-icon"/></div>
            <div className="finance-row"><span>Налоговые поступления</span><strong className="green">+{money(income)}</strong></div>
            <div className="finance-row"><span>Содержание города</span><strong className="red">−{money(expenses)}</strong></div>
            <div className="finance-total"><span>Баланс за день</span><strong className={balance >= 0 ? 'green' : 'red'}>{balance >= 0 ? '+' : '−'}{money(Math.abs(balance))}</strong></div>
            <div className="economy-note">Доходы начисляются при переходе на следующий день.</div>
          </section>

          <section className="panel services-panel">
            <div className="panel-heading compact"><div><div className="eyebrow">ИНФРАСТРУКТУРА</div><h2>Городские службы</h2></div></div>
            <Service icon={Zap} label="Электроснабжение" value={powerCapacity + " ед. мощности"} active/>
            <Service icon={Droplets} label="Водоснабжение" value={waterCapacity + " ед. мощности"} active/>
            <Service icon={Shield} label="Безопасность" value="Не организована" active={false}/>
            <Service icon={HeartPulse} label="Медицина" value={counts.clinic ? 'Есть поликлиника' : 'Нет поликлиники'} active={!!counts.clinic}/>
          </section>
        </aside>
      </div>

      <section className="bottom-bar">
        <div className="event-message"><div className="event-icon"><Activity size={17}/></div><div><strong>События города</strong><span>{notice}</span></div></div>
        <div className="time-controls"><button className="auto-toggle" onClick={()=>setRunning(v=>!v)}>{running?<Pause size={13}/>:<Play size={13} fill="currentColor"/>}{running?'Пауза':'Авто'}</button><span className="speed-label">СКОРОСТЬ</span><button className={speed===1?'speed-active':''} onClick={()=>setSpeed(1)}>1×</button><button className={speed===2?'speed-active':''} onClick={()=>setSpeed(2)}>2×</button><button className={speed===3?'speed-active':''} onClick={()=>setSpeed(3)}>3×</button><button className="next-day" onClick={nextDay}><Play size={14} fill="currentColor"/> Следующий день</button></div>
      </section>
      <footer><span>© 2026 CITY LIFE</span><span>Ранний прототип · Версия 0.1.0</span><span>Стройте город. Создавайте будущее.</span></footer>
    </main>
    {showGuide && <div className="modal-backdrop" onClick={()=>setShowGuide(false)}><div className="guide-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setShowGuide(false)}>×</button><div className="eyebrow">КРАТКОЕ РУКОВОДСТВО</div><h2>Как играть в City Life</h2><p>Выберите инструмент строительства справа, затем нажмите на свободную клетку карты.</p><ul><li><b>Дороги</b> — соединяют районы и дают доступ к участкам.</li><li><b>Зонирование</b> — отметьте жилые, торговые и промышленные участки. При наличии спроса и денег они постепенно застроятся автоматически.</li><li><b>Жилые дома</b> — увеличивают вместимость города.</li><li><b>Магазины и предприятия</b> — создают рабочие места и доход.</li><li><b>Парки, школы и поликлиники</b> — развивают городскую среду.</li><li><b>Электростанции и водозаборы</b> — увеличивают мощность коммунальных сетей.</li><li><b>Улучшение зданий</b> — выберите построенный объект и повысьте его уровень.</li><li><b>Следующий день</b> — начисляет доходы, расходы и обновляет население.</li></ul><p className="guide-tip">Совет: начинайте с дорог, затем стройте жильё вплотную к ним.</p><button className="primary-btn" onClick={()=>setShowGuide(false)}>Понятно</button></div></div>}
  </div>;
}

function money(n: number) { return Math.round(n).toLocaleString('ru-RU') + ' ₽'; }
function Metric({icon: Icon,label,value,sub,positive,tone}:{icon:any;label:string;value:string;sub:string;positive?:boolean;tone?:string}) {
  return <div className="metric-card"><div className="metric-top"><span>{label}</span><div className="metric-icon"><Icon size={17}/></div></div><strong className="metric-value">{value}</strong><div className={`metric-sub ${positive===false?'red':positive===true?'green':tone==='warn'?'amber':''}`}>{sub}</div></div>;
}
function ToolButton({kind,active,onClick}:{kind:Tool;active:boolean;onClick:()=>void}) {
  const Icon=icons[kind];
  return <button className={`tool-button ${active?'tool-active':''}`} onClick={onClick}><span className="tool-icon"><Icon size={17}/></span><span className="tool-name">{names[kind]}</span><span className="tool-price">{kind==='bulldoze'?'35%':money(prices[kind])}</span></button>;
}
function TileIcon({kind}:{kind:Kind}) {
  const mapIcons:Record<string,any>={home:Home,shop:ShoppingBag,factory:Factory,park:Trees,school:GraduationCap,clinic:HeartPulse,power:Zap,water:Droplets};
  const Icon=mapIcons[kind];
  return Icon?<Icon size="55%" strokeWidth={2.2}/>:null;
}
function Demand({label,value,color}:{label:string;value:number;color:string}) {
  return <div className="demand-row"><div className="demand-label"><span>{label}</span><b>{value === 0 ? 'Нет спроса' : `Спрос: ${value}/5`}</b></div><div className="demand-track"><span className={`demand-fill demand-${color}`} style={{width:`${value * 20}%`}}/></div></div>;
}
function Service({icon:Icon,label,value,active}:{icon:any;label:string;value:string;active:boolean}) {
  return <div className="service-row"><div className={`service-icon ${active?'service-on':''}`}><Icon size={15}/></div><div className="service-copy"><strong>{label}</strong><small>{value}</small></div><span className={`status-dot ${active?'status-on':''}`}/></div>;
}
