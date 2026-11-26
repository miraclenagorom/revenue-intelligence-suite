import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, CheckCircle2, ChevronRight, RotateCcw, Target, Zap, BarChart3, Layers } from 'lucide-react';

interface DiagnosticToolProps {
  isDarkMode: boolean;
}

const steps = [
  {
    id: 1,
    question: "What's your primary business goal right now?",
    options: [
      { label: "Scaling existing revenue", value: "scale", icon: <Zap className="w-4 h-4" /> },
      { label: "Improving operational efficiency", value: "efficiency", icon: <Layers className="w-4 h-4" /> },
      { label: "Launching a new product/service", value: "launch", icon: <Target className="w-4 h-4" /> },
      { label: "Understanding our data better", value: "data", icon: <BarChart3 className="w-4 h-4" /> }
    ]
  },
  {
    id: 2,
    question: "What's the biggest hurdle to that goal?",
    options: [
      { label: "Lack of clear strategy", value: "strategy" },
      { label: "Inefficient processes", value: "process" },
      { label: "Data is messy or unused", value: "data_mess" },
      { label: "Brand isn't resonating", value: "branding" }
    ]
  },
  {
    id: 3,
    question: "How do you currently make strategic decisions?",
    options: [
      { label: "Mostly gut feeling/intuition", value: "gut" },
      { label: "Basic Excel tracking", value: "excel" },
      { label: "Advanced dashboards/BI", value: "bi" },
      { label: "We don't have a formal process", value: "none" }
    ]
  }
];

const results = {
  scale: {
    title: "The Scale Architect",
    desc: "You have a working model, but you're hitting a ceiling. You need a structured growth framework to remove bottlenecks and automate expansion.",
    recommendation: "Focus on SKU-level profitability and automated lead capture systems."
  },
  efficiency: {
    title: "The Efficiency Engineer",
    desc: "You're growing, but it's getting messy. Your operational overhead is eating your margins.",
    recommendation: "A full operational audit and cost-center optimization is your highest ROI move."
  },
  launch: {
    title: "The Market Entry Specialist",
    desc: "You're entering a new phase. You need a data-backed UX strategy to ensure your launch isn't just a guess.",
    recommendation: "Prioritize cohort analysis and multi-touch attribution from day one."
  },
  data: {
    title: "The Insight Seeker",
    desc: "You're sitting on a goldmine of data but don't have the map. You're making decisions in the dark.",
    recommendation: "We should build a custom Power BI dashboard to translate your raw numbers into growth levers."
  }
};

export default function DiagnosticTool({ isDarkMode }: DiagnosticToolProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [showResult, setShowResult] = useState(false);

  const handleAnswer = (value: string) => {
    const newAnswers = [...answers, value];
    setAnswers(newAnswers);
    
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      setShowResult(true);
    }
  };

  const reset = () => {
    setCurrentStep(0);
    setAnswers([]);
    setShowResult(false);
  };

  const resultKey = answers[0] as keyof typeof results;
  const result = results[resultKey] || results.scale;

  return (
    <div className={`p-8 md:p-12 border rounded-3xl transition-all ${isDarkMode ? 'bg-navy border-white/10 shadow-2xl' : 'bg-white border-navy/10 shadow-xl'}`}>
      <AnimatePresence mode="wait">
        {!showResult ? (
          <motion.div
            key="step"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            className="space-y-8"
          >
            <div className="flex items-center justify-between mb-8">
              <div className="flex gap-2">
                {steps.map((_, i) => (
                  <div 
                    key={i} 
                    className={`h-1 w-8 rounded-full transition-all ${i <= currentStep ? (isDarkMode ? 'bg-white' : 'bg-navy') : (isDarkMode ? 'bg-white/10' : 'bg-navy/10')}`} 
                  />
                ))}
              </div>
              <span className="text-[10px] font-bold uppercase tracking-widest opacity-40">Step {currentStep + 1} of {steps.length}</span>
            </div>

            <h3 className={`text-2xl md:text-3xl font-bold tracking-tight ${isDarkMode ? 'text-white' : 'text-navy'}`}>
              {steps[currentStep].question}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {steps[currentStep].options.map((option, i) => (
                <button
                  key={i}
                  onClick={() => handleAnswer(option.value)}
                  className={`p-6 text-left border transition-all group flex items-center justify-between ${isDarkMode ? 'bg-white/5 border-white/10 text-white hover:bg-white/10 hover:border-white' : 'bg-navy/5 border-navy/10 text-navy hover:bg-navy hover:text-white'}`}
                >
                  <div className="flex items-center gap-3">
                    {option.icon && <div className="opacity-60 group-hover:opacity-100 transition-opacity">{option.icon}</div>}
                    <span className="text-sm font-bold">{option.label}</span>
                  </div>
                  <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-all translate-x-[-10px] group-hover:translate-x-0" />
                </button>
              ))}
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="result"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="text-center space-y-8"
          >
            <div className={`inline-block p-3 rounded-full mb-4 ${isDarkMode ? 'bg-white/10 text-white' : 'bg-navy/5 text-navy'}`}>
              <CheckCircle2 className="w-8 h-8" />
            </div>
            
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.3em] opacity-40 mb-2">Your Growth Profile</div>
              <h3 className={`text-3xl md:text-4xl font-black italic tracking-tighter mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                {result.title}
              </h3>
              <p className={`text-lg opacity-60 max-w-xl mx-auto mb-8 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                {result.desc}
              </p>
            </div>

            <div className={`p-8 rounded-2xl border text-left ${isDarkMode ? 'bg-white/5 border-white/10' : 'bg-navy/5 border-navy/5'}`}>
              <div className="text-xs font-bold uppercase tracking-widest opacity-40 mb-4">Strategic Recommendation</div>
              <p className={`font-bold text-lg ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                {result.recommendation}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-4 justify-center pt-4">
              <button 
                onClick={reset}
                className={`px-8 py-4 text-xs font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2 border ${isDarkMode ? 'border-white/20 text-white hover:bg-white/5' : 'border-navy/20 text-navy hover:bg-navy/5'}`}
              >
                <RotateCcw className="w-3 h-3" /> Start Over
              </button>
              <a 
                href="https://calendly.com/miranagorom/business-clarity-call"
                target="_blank"
                rel="noopener noreferrer"
                className={`px-8 py-4 text-xs font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${isDarkMode ? 'bg-white text-navy hover:bg-white/90' : 'bg-navy text-white hover:bg-navy-light'}`}
              >
                Discuss This Result <ArrowRight className="w-3 h-3" />
              </a>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
