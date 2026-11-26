import React, { useState, useMemo } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts';
import { TrendingUp, Calculator, ArrowRight, Info } from 'lucide-react';

interface GrowthCalculatorProps {
  isDarkMode: boolean;
}

export default function GrowthCalculator({ isDarkMode }: GrowthCalculatorProps) {
  const [revenue, setRevenue] = useState(100000);
  const [growthRate, setGrowthRate] = useState(15);
  const [months, setMonths] = useState(12);

  const data = useMemo(() => {
    const points = [];
    let currentRevenue = revenue;
    for (let i = 0; i <= months; i++) {
      points.push({
        month: `M${i}`,
        revenue: Math.round(currentRevenue),
      });
      currentRevenue *= (1 + growthRate / 100 / 12);
    }
    return points;
  }, [revenue, growthRate, months]);

  const finalRevenue = data[data.length - 1].revenue;
  const totalGrowth = ((finalRevenue - revenue) / revenue * 100).toFixed(1);

  return (
    <div className={`p-8 border rounded-2xl transition-all ${isDarkMode ? 'bg-navy border-white/10 shadow-2xl shadow-white/5' : 'bg-white border-navy/10 shadow-xl'}`}>
      <div className="flex flex-col md:flex-row gap-12">
        {/* Controls */}
        <div className="flex-1 space-y-8">
          <div className="flex items-center gap-3 mb-2">
            <div className={`p-2 rounded-lg ${isDarkMode ? 'bg-white/10 text-white' : 'bg-navy/5 text-navy'}`}>
              <Calculator className="w-5 h-5" />
            </div>
            <h3 className={`text-xl font-bold ${isDarkMode ? 'text-white' : 'text-navy'}`}>Growth Simulator</h3>
          </div>
          
          <p className={`text-sm opacity-60 leading-relaxed ${isDarkMode ? 'text-white' : 'text-navy'}`}>
            Estimate your business trajectory based on current data. This is a simplified model of exponential growth.
          </p>

          <div className="space-y-6">
            <div className="space-y-3">
              <div className="flex justify-between text-xs font-bold uppercase tracking-widest opacity-60">
                <span>Current Monthly Revenue</span>
                <span>${revenue.toLocaleString()}</span>
              </div>
              <input 
                type="range" 
                min="10000" 
                max="1000000" 
                step="10000"
                value={revenue}
                onChange={(e) => setRevenue(Number(e.target.value))}
                className="w-full h-1.5 bg-navy/10 rounded-lg appearance-none cursor-pointer accent-navy dark:accent-white dark:bg-white/10"
              />
            </div>

            <div className="space-y-3">
              <div className="flex justify-between text-xs font-bold uppercase tracking-widest opacity-60">
                <span>Target Annual Growth Rate</span>
                <span>{growthRate}%</span>
              </div>
              <input 
                type="range" 
                min="1" 
                max="300" 
                step="1"
                value={growthRate}
                onChange={(e) => setGrowthRate(Number(e.target.value))}
                className="w-full h-1.5 bg-navy/10 rounded-lg appearance-none cursor-pointer accent-navy dark:accent-white dark:bg-white/10"
              />
            </div>

            <div className="space-y-3">
              <div className="flex justify-between text-xs font-bold uppercase tracking-widest opacity-60">
                <span>Time Horizon (Months)</span>
                <span>{months}</span>
              </div>
              <input 
                type="range" 
                min="6" 
                max="60" 
                step="6"
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
                className="w-full h-1.5 bg-navy/10 rounded-lg appearance-none cursor-pointer accent-navy dark:accent-white dark:bg-white/10"
              />
            </div>
          </div>

          <div className={`p-6 rounded-xl border ${isDarkMode ? 'bg-white/5 border-white/10' : 'bg-navy/5 border-navy/5'}`}>
            <div className="flex items-center gap-2 mb-2 text-xs font-bold uppercase tracking-widest opacity-60">
              <TrendingUp className="w-3 h-3" />
              Projected Outcome
            </div>
            <div className={`text-3xl font-black tracking-tighter ${isDarkMode ? 'text-white' : 'text-navy'}`}>
              ${finalRevenue.toLocaleString()}
            </div>
            <div className="text-xs font-bold text-green-500 mt-1">
              +{totalGrowth}% Growth over {months} months
            </div>
          </div>
        </div>

        {/* Chart */}
        <div className="flex-[1.5] min-h-[300px] relative">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data}>
              <defs>
                <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={isDarkMode ? "#ffffff" : "#0a0a23"} stopOpacity={0.3}/>
                  <stop offset="95%" stopColor={isDarkMode ? "#ffffff" : "#0a0a23"} stopOpacity={0}/>
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDarkMode ? "rgba(255,255,255,0.05)" : "rgba(10,10,35,0.05)"} />
              <XAxis 
                dataKey="month" 
                axisLine={false} 
                tickLine={false} 
                tick={{ fontSize: 10, fill: isDarkMode ? "rgba(255,255,255,0.4)" : "rgba(10,10,35,0.4)" }}
                dy={10}
              />
              <YAxis 
                hide 
                domain={['dataMin', 'dataMax']} 
              />
              <Tooltip 
                contentStyle={{ 
                  backgroundColor: isDarkMode ? '#0a0a23' : '#ffffff',
                  border: isDarkMode ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(10,10,35,0.1)',
                  borderRadius: '12px',
                  fontSize: '12px',
                  fontWeight: 'bold'
                }}
                itemStyle={{ color: isDarkMode ? '#ffffff' : '#0a0a23' }}
                formatter={(value: number) => [`$${value.toLocaleString()}`, 'Revenue']}
              />
              <Area 
                type="monotone" 
                dataKey="revenue" 
                stroke={isDarkMode ? "#ffffff" : "#0a0a23"} 
                strokeWidth={3}
                fillOpacity={1} 
                fill="url(#colorRev)" 
                animationDuration={1000}
              />
            </AreaChart>
          </ResponsiveContainer>
          
          <div className="absolute top-0 right-0 flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest opacity-40">
            <Info className="w-3 h-3" />
            Interactive Visualization
          </div>
        </div>
      </div>
    </div>
  );
}
