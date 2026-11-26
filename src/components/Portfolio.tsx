import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRight, BarChart3, Target, Video, Palette, Briefcase, CheckCircle2, Mail, ExternalLink, ChevronRight, Github, X, Play, Sun, Moon, Sparkles, TrendingUp, Layers, Zap, Quote, Send, Database, Code, Layout, PieChart } from 'lucide-react';
// import miracleHeadshot from '../miracle-headshot.png';
// import ImageRefiner from './ImageRefiner';
import GrowthCalculator from './GrowthCalculator';
import DiagnosticTool from './DiagnosticTool';

export default function Portfolio() {
  const [activeVideo, setActiveVideo] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [activeBottleneck, setActiveBottleneck] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [email, setEmail] = useState('');
  const [isSubscribed, setIsSubscribed] = useState(false);
  // const [currentHeadshot, setCurrentHeadshot] = useState(miracleHeadshot);

  useEffect(() => {
    const handleScroll = () => {
      const totalHeight = document.documentElement.scrollHeight - window.innerHeight;
      const progress = (window.scrollY / totalHeight) * 100;
      setScrollProgress(progress);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  const closeVideo = () => setActiveVideo(null);

  const copyEmail = () => {
    navigator.clipboard.writeText('miranagorom@gmail.com');
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={`min-h-screen transition-colors duration-500 ${isDarkMode ? 'bg-navy text-white' : 'bg-white text-navy'} selection:bg-navy selection:text-white dark:selection:bg-white dark:selection:text-navy`}>
      
      {/* Scroll Progress Bar */}
      <div className="fixed top-0 left-0 w-full h-1 z-[100] pointer-events-none">
        <motion.div 
          className={`h-full ${isDarkMode ? 'bg-white' : 'bg-navy'}`}
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {/* Navigation */}
      <nav className={`fixed top-0 w-full z-40 backdrop-blur-md border-b transition-colors duration-500 ${isDarkMode ? 'bg-navy/80 border-white/10' : 'bg-white/80 border-navy/5'}`}>
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <motion.span
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.5 }}
            className={`font-bold text-xl tracking-tighter transition-colors ${isDarkMode ? 'text-white' : 'text-navy'}`}
          >
            Miracle Maduabuchi
          </motion.span>
          <div className="flex items-center gap-4 md:gap-8">
            <div className="hidden md:flex items-center gap-8 text-sm font-medium uppercase tracking-widest opacity-60">
              <a href="#services" className={`hover:opacity-100 transition-opacity ${isDarkMode ? 'text-white' : 'text-navy'}`}>Services</a>
              <a href="#work" className={`hover:opacity-100 transition-opacity ${isDarkMode ? 'text-white' : 'text-navy'}`}>Work</a>
              <a href="#story" className={`hover:opacity-100 transition-opacity ${isDarkMode ? 'text-white' : 'text-navy'}`}>My Story</a>
              <a href="https://www.linkedin.com/in/miracle-maduabuchi/" target="_blank" rel="noopener noreferrer" className={`hover:opacity-100 transition-opacity ${isDarkMode ? 'text-white' : 'text-navy'}`}>LinkedIn</a>
              <a href="mailto:miranagorom@gmail.com" className={`hover:opacity-100 transition-opacity ${isDarkMode ? 'text-white' : 'text-navy'}`}>Email</a>
            </div>
            
            <button 
              onClick={() => setIsDarkMode(!isDarkMode)}
              className={`p-2 rounded-full transition-colors ${isDarkMode ? 'hover:bg-white/10 text-white' : 'hover:bg-navy/5 text-navy'}`}
              aria-label="Toggle Dark Mode"
            >
              {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>

            <a href="https://calendly.com/miranagorom/business-clarity-call" target="_blank" rel="noopener noreferrer" className={`px-5 py-2 text-sm font-medium uppercase tracking-widest transition-all ${isDarkMode ? 'bg-white text-navy hover:bg-white/90' : 'bg-navy text-white hover:bg-navy-light'}`}>Book a Call</a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-40 pb-20 px-6 min-h-[80vh] flex items-center">
        <div className="max-w-7xl mx-auto w-full">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.8 }}
            className="max-w-5xl mx-auto text-center"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: 0.2, duration: 0.8 }}
              className="mb-12 flex flex-col items-center"
            >
              <h1 className={`text-5xl md:text-8xl tracking-tighter mb-8 leading-[0.9] text-balance ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                <span className="font-black block">
                  {"A Data Driven Growth Architect".split(" ").map((word, i) => (
                    <motion.span
                      key={i}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.4 + (i * 0.1), duration: 0.5 }}
                      className={`inline-block mr-[0.4em] ${i % 2 === 0 ? 'font-serif italic' : 'font-sans'}`}
                    >
                      {word}
                    </motion.span>
                  ))}
                </span>
              </h1>
            </motion.div>

            <p className={`text-xl md:text-2xl mb-12 max-w-3xl mx-auto leading-relaxed ${isDarkMode ? 'text-white/70' : 'text-navy/70'}`}>
              I help businesses solve problems, improve performance, and scale using data, strategy, and creative execution. No buzzwords. Just results.
            </p>
            <div className="flex flex-col sm:flex-row gap-6 justify-center">
              <a href="https://calendly.com/miranagorom/business-clarity-call" target="_blank" rel="noopener noreferrer" className={`px-10 py-5 font-bold text-lg flex items-center justify-center gap-2 transition-all group shadow-xl ${isDarkMode ? 'bg-white text-navy hover:bg-white/90 shadow-white/5' : 'bg-navy text-white hover:bg-navy-light shadow-navy/20'}`}>
                Book a Strategy Call <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </a>
              <a href="#work" className={`px-10 py-5 border-2 font-bold text-lg flex items-center justify-center gap-2 transition-all ${isDarkMode ? 'border-white text-white hover:bg-white/5' : 'border-navy text-navy hover:bg-navy/5'}`}>
                View My Work
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Trusted Tools Grid */}
      <section className={`py-20 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-8 items-center opacity-40 grayscale hover:grayscale-0 transition-all duration-700">
            {[
              { name: "Excel", icon: <Database className="w-5 h-5" /> },
              { name: "SQL", icon: <Code className="w-5 h-5" /> },
              { name: "Power BI", icon: <BarChart3 className="w-5 h-5" /> },
              { name: "Python", icon: <Zap className="w-5 h-5" /> },
              { name: "Figma", icon: <Layout className="w-5 h-5" /> },
              { name: "Tableau", icon: <PieChart className="w-5 h-5" /> }
            ].map((tool, i) => (
              <div key={i} className="flex items-center justify-center gap-3 group">
                <div className={`p-2 rounded-lg transition-colors ${isDarkMode ? 'bg-white/10 text-white group-hover:bg-white group-hover:text-navy' : 'bg-navy/5 text-navy group-hover:bg-navy group-hover:text-white'}`}>
                  {tool.icon}
                </div>
                <span className="text-xs font-bold uppercase tracking-widest">{tool.name}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Services Section - Bento Grid Refactor */}
      <section id="services" className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="mb-20">
            <h2 className={`text-4xl md:text-5xl font-bold tracking-tight mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Core Expertise</h2>
            <p className={`text-lg opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Specialized solutions for startups and growing brands.</p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-6 lg:grid-cols-12 gap-6">
            {/* Large Feature 1 */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className={`md:col-span-6 lg:col-span-8 p-10 border transition-all group flex flex-col justify-between ${isDarkMode ? 'border-white/10 hover:border-white bg-white/5' : 'border-navy/10 hover:border-navy bg-white shadow-sm hover:shadow-xl'}`}
            >
              <div>
                <div className={`w-12 h-12 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <BarChart3 className="w-6 h-6" />
                </div>
                <h3 className={`text-2xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Data Analysis & Insights</h3>
                <p className={`text-lg mb-8 opacity-60 max-w-xl ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  I turn raw data into strategic growth levers. Using Excel, SQL, and Power BI to identify inefficiencies and unlock hidden revenue streams.
                </p>
              </div>
              
              <div className="grid grid-cols-2 gap-8 py-8 border-t border-white/10">
                <div>
                  <div className={`text-[10px] uppercase tracking-widest font-bold opacity-40 mb-1 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Target</div>
                  <div className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-navy'}`}>Data-rich, insight-poor brands</div>
                </div>
                <div>
                  <div className={`text-[10px] uppercase tracking-widest font-bold opacity-40 mb-1 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Outcome</div>
                  <div className={`text-sm font-bold ${isDarkMode ? 'text-white' : 'text-navy'}`}>Clear, actionable growth roadmaps</div>
                </div>
              </div>
            </motion.div>

            {/* Medium Feature 1 */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className={`md:col-span-3 lg:col-span-4 p-8 border transition-all group flex flex-col justify-between ${isDarkMode ? 'border-white/10 hover:border-white bg-white/5' : 'border-navy/10 hover:border-navy bg-white shadow-sm hover:shadow-xl'}`}
            >
              <div>
                <div className={`w-12 h-12 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <Target className="w-6 h-6" />
                </div>
                <h3 className={`text-xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Growth Consulting</h3>
                <p className={`text-sm opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  High-level strategy to restructure and optimize your business model for scale.
                </p>
              </div>
              <div className={`mt-8 pt-6 border-t ${isDarkMode ? 'border-white/10' : 'border-navy/5'}`}>
                <div className={`text-[10px] uppercase tracking-widest font-bold opacity-40 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Result: Sustainable Expansion</div>
              </div>
            </motion.div>

            {/* Medium Feature 2 */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.2 }}
              className={`md:col-span-3 lg:col-span-4 p-8 border transition-all group flex flex-col justify-between ${isDarkMode ? 'border-white/10 hover:border-white bg-white/5' : 'border-navy/10 hover:border-navy bg-white shadow-sm hover:shadow-xl'}`}
            >
              <div>
                <div className={`w-12 h-12 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <Briefcase className="w-6 h-6" />
                </div>
                <h3 className={`text-xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Product Strategy</h3>
                <p className={`text-sm opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  End-to-end management from UX strategy to high-converting launch.
                </p>
              </div>
              <div className={`mt-8 pt-6 border-t ${isDarkMode ? 'border-white/10' : 'border-navy/5'}`}>
                <div className={`text-[10px] uppercase tracking-widest font-bold opacity-40 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Result: Scalable Solutions</div>
              </div>
            </motion.div>

            {/* Large Feature 2 */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.3 }}
              className={`md:col-span-6 lg:col-span-8 p-10 border transition-all group flex flex-col md:flex-row gap-10 ${isDarkMode ? 'border-white/10 hover:border-white bg-white/5' : 'border-navy/10 hover:border-navy bg-white shadow-sm hover:shadow-xl'}`}
            >
              <div className="flex-1">
                <div className={`w-12 h-12 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <Video className="w-6 h-6" />
                </div>
                <h3 className={`text-2xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>High-Impact Storytelling</h3>
                <p className={`text-sm mb-6 opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  Brand ad strategy that positions you as a market leader. I combine data insights with emotional storytelling to drive conversions.
                </p>
                <button 
                  onClick={() => setActiveVideo("https://www.instagram.com/reel/DGWBrOUq_C4/?utm_source=ig_web_copy_link&igsh=MzRlODBiNWFlZA==")}
                  className={`flex items-center gap-2 text-xs font-bold uppercase tracking-widest transition-colors group/link ${isDarkMode ? 'text-white hover:text-white/70' : 'text-navy hover:text-navy-light'}`}
                >
                  View Sample <Play className="w-3 h-3 group-hover/link:scale-110 transition-transform" />
                </button>
              </div>
              <div className={`flex-1 p-6 rounded-xl ${isDarkMode ? 'bg-white/5' : 'bg-navy/5'}`}>
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                    <span className="text-xs font-bold opacity-80 uppercase tracking-widest">Increased Trust</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                    <span className="text-xs font-bold opacity-80 uppercase tracking-widest">Higher Conversion</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                    <span className="text-xs font-bold opacity-80 uppercase tracking-widest">Market Authority</span>
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Small Feature */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.4 }}
              className={`md:col-span-6 lg:col-span-12 p-10 border transition-all group flex flex-col md:flex-row items-center justify-between gap-10 ${isDarkMode ? 'border-white/10 hover:border-white bg-white/5' : 'border-navy/10 hover:border-navy bg-white shadow-sm hover:shadow-xl'}`}
            >
              <div className="flex-1">
                <div className={`w-12 h-12 flex items-center justify-center mb-6 group-hover:scale-110 transition-transform ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <Palette className="w-6 h-6" />
                </div>
                <h3 className={`text-2xl font-bold mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Brand Positioning</h3>
                <p className={`text-sm opacity-60 max-w-xl ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  The Light Strategy Forge specializes in moving your brand from commodity to premium market authority.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-4">
                <a 
                  href="https://www.linkedin.com/company/106531635/admin/dashboard/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`px-6 py-3 text-xs font-bold uppercase tracking-widest transition-all flex items-center gap-2 ${isDarkMode ? 'bg-white text-navy hover:bg-white/90' : 'bg-navy text-white hover:bg-navy-light'}`}
                >
                  The Light Strategy Forge <ArrowRight className="w-3 h-3" />
                </a>
                <a 
                  href="https://www.linkedin.com/company/parakletus-hub-nigeria/posts/?feedView=all"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`px-6 py-3 text-xs font-bold uppercase tracking-widest transition-all flex items-center gap-2 border ${isDarkMode ? 'border-white text-white hover:bg-white/5' : 'border-navy text-navy hover:bg-navy/5'}`}
                >
                  Parakletus Edtech <ArrowRight className="w-3 h-3" />
                </a>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Interactive Data Section */}
      <section className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="mb-20 text-center">
            <h2 className={`text-4xl md:text-5xl font-bold tracking-tight mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Visualize Your Growth</h2>
            <p className={`text-lg opacity-60 max-w-2xl mx-auto ${isDarkMode ? 'text-white' : 'text-navy'}`}>
              I don't just talk about growth; I model it. Use this simulator to see the potential impact of data-driven optimization on your revenue.
            </p>
          </div>
          <GrowthCalculator isDarkMode={isDarkMode} />
        </div>
      </section>

      {/* Case Studies Section */}
      <section id="work" className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-white/5' : 'bg-off-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="mb-20 flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div>
              <h2 className={`text-4xl md:text-5xl font-bold tracking-tight mb-4 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Business Problems I’ve Solved</h2>
              <p className={`text-lg opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Real-world impact through structured analysis.</p>
            </div>
            <div className={`flex items-center gap-2 font-bold uppercase tracking-widest text-sm ${isDarkMode ? 'text-white' : 'text-navy'}`}>
              <CheckCircle2 className="w-5 h-5" /> 100% Execution Rate
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-12">
            {[
              {
                title: "Profit Margin Analysis",
                problem: "Declining net margins despite increasing top-line revenue.",
                approach: "Granular cost-center auditing and SKU-level profitability mapping.",
                tools: "Excel, Power BI",
                impact: "Identified 15% leakage in operational overhead; restored margins within 90 days.",
                link: "https://github.com/miraclenagorom"
              },
              {
                title: "Supply Chain Optimization",
                problem: "Inventory bottlenecks causing 20% stock-out rate on high-demand items.",
                approach: "Predictive demand modeling and lead-time variability analysis.",
                tools: "SQL, Python",
                impact: "Reduced stock-outs by 85% and optimized warehouse turnover by 30%.",
                link: "https://github.com/miraclenagorom"
              },
              {
                title: "Digital Marketing Audit",
                problem: "High CAC (Customer Acquisition Cost) with low LTV (Lifetime Value).",
                approach: "Cohort analysis and multi-touch attribution modeling.",
                tools: "Google Analytics, SQL",
                impact: "Shifted budget to high-retention channels, reducing CAC by 40%.",
                link: "https://github.com/miraclenagorom"
              },
              {
                title: "Product Management (Web Dev)",
                problem: "Business lacked a digital hub for lead capture and authority building.",
                approach: "End-to-end management of website development, from UX strategy to launch.",
                tools: "Figma, Project Management Frameworks",
                impact: "Launched a high-converting platform that automated 60% of lead inquiries.",
                link: "https://www.linkedin.com/company/parakletus-hub-nigeria/posts/?feedView=all"
              },
              {
                title: "Growth Architect Portfolio",
                problem: "Need for a high-performance, data-driven personal brand platform to showcase complex growth models.",
                approach: "Conceptualized and managed the development of a React-based portfolio with integrated interactive simulators.",
                tools: "React, Tailwind CSS, Recharts, AI-Assisted Development",
                impact: "Created a live, interactive authority platform that demonstrates technical and strategic capabilities in real-time.",
                link: "https://ais-pre-tjkc6pp5tjcznf76sdnala-723306418191.europe-west2.run.app"
              }
            ].map((project, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                className={`p-10 border transition-all ${isDarkMode ? 'bg-navy border-white/10 shadow-lg' : 'bg-white border-navy/5 shadow-sm hover:shadow-xl'}`}
              >
                <h3 className={`text-2xl font-bold mb-6 ${isDarkMode ? 'text-white' : 'text-navy'}`}>{project.title}</h3>
                <div className="space-y-6">
                  <div>
                    <h4 className={`text-xs uppercase tracking-widest font-bold mb-2 opacity-40 ${isDarkMode ? 'text-white' : 'text-navy'}`}>The Problem</h4>
                    <p className={`opacity-80 ${isDarkMode ? 'text-white' : 'text-navy'}`}>{project.problem}</p>
                  </div>
                  <div>
                    <h4 className={`text-xs uppercase tracking-widest font-bold mb-2 opacity-40 ${isDarkMode ? 'text-white' : 'text-navy'}`}>The Approach</h4>
                    <p className={`opacity-80 ${isDarkMode ? 'text-white' : 'text-navy'}`}>{project.approach}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {project.tools.split(', ').map((tool, j) => (
                      <span key={j} className={`px-3 py-1 text-[10px] font-bold uppercase tracking-tighter ${isDarkMode ? 'bg-white/10 text-white' : 'bg-navy/5 text-navy'}`}>
                        {tool}
                      </span>
                    ))}
                  </div>
                  <div className={`pt-6 border-t flex items-center justify-between gap-4 ${isDarkMode ? 'border-white/10' : 'border-navy/5'}`}>
                    <div>
                      <h4 className={`text-xs uppercase tracking-widest font-bold mb-2 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Business Impact</h4>
                      <p className={`font-medium ${isDarkMode ? 'text-white' : 'text-navy'}`}>{project.impact}</p>
                    </div>
                    <a 
                      href={project.link} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className={`flex-shrink-0 w-10 h-10 flex items-center justify-center transition-all group/link ${isDarkMode ? 'bg-white/10 text-white hover:bg-white hover:text-navy' : 'bg-navy/5 text-navy hover:bg-navy hover:text-white'}`}
                      title="View Case Study"
                    >
                      <ExternalLink className="w-4 h-4 group-hover/link:scale-110 transition-transform" />
                    </a>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.4 }}
            className="mt-20 text-center"
          >
            <a 
              href="https://github.com/miraclenagorom" 
              target="_blank" 
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-3 px-10 py-5 font-bold text-lg transition-all shadow-xl group ${isDarkMode ? 'bg-white text-navy hover:bg-white/90 shadow-white/5' : 'bg-navy text-white hover:bg-navy-light shadow-navy/20'}`}
            >
              <Github className="w-6 h-6" />
              View Full Data Analytics Portfolio on GitHub
              <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
            </a>
          </motion.div>
        </div>
      </section>

      {/* My Story Section */}
      <section id="story" className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-white/5' : 'bg-off-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-2 gap-20 items-center">
            <motion.div
              initial={{ opacity: 0, x: -30 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
            >
              <h2 className={`text-4xl md:text-5xl font-bold tracking-tight mb-8 ${isDarkMode ? 'text-white' : 'text-navy'}`}>My Story.</h2>
              <div className={`space-y-6 text-lg leading-relaxed opacity-80 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                <p>
                  My journey didn't start with numbers; it started with people. With a background in <span className="font-bold italic">Human Resources</span>, I spent years understanding the complexities of human behavior, organizational dynamics, and what truly drives performance.
                </p>
                <p>
                  But I soon realized that while empathy is essential, <span className="font-bold italic">data is the ultimate truth-teller</span>. This realization sparked my transition into Data Analytics—bridging the gap between human intuition and objective insights.
                </p>
                <p>
                  Today, as the <span className="font-bold italic underline decoration-orange-500">Founder of The Light Strategy Forge</span>, I combine these two worlds. I don't just look at spreadsheets; I look at the stories they tell about your business, your customers, and your growth potential.
                </p>
                
                <div className="pt-8">
                  <svg width="200" height="80" viewBox="0 0 200 80" className={`opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                    <path 
                      d="M20,50 C40,20 60,80 80,40 C100,10 120,60 140,30 C160,10 180,50 190,40" 
                      fill="none" 
                      stroke="currentColor" 
                      strokeWidth="2" 
                      strokeLinecap="round"
                      className="animate-draw"
                    />
                    <text x="20" y="75" className={`text-[10px] uppercase tracking-[0.4em] font-bold ${isDarkMode ? 'fill-white' : 'fill-navy'}`}>Miracle Maduabuchi</text>
                  </svg>
                </div>
              </div>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ duration: 0.8 }}
              className="relative"
            >
              <div className={`aspect-square rounded-full border-2 border-dashed p-8 flex items-center justify-center ${isDarkMode ? 'border-white/20' : 'border-navy/20'}`}>
                <div className={`w-full h-full rounded-full flex flex-col items-center justify-center text-center p-12 ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <div className="text-4xl font-black mb-4 tracking-tighter italic">HR → DATA</div>
                  <p className="text-sm uppercase tracking-widest font-bold opacity-60">The Evolution of a Growth Architect</p>
                </div>
              </div>
              {/* Decorative Elements */}
              <div className="absolute -top-4 -right-4 w-24 h-24 bg-orange-500 rounded-full mix-blend-multiply filter blur-2xl opacity-20 animate-pulse" />
              <div className="absolute -bottom-4 -left-4 w-32 h-32 bg-blue-500 rounded-full mix-blend-multiply filter blur-2xl opacity-20 animate-pulse delay-700" />
            </motion.div>
          </div>
        </div>
      </section>

      {/* How I Think Section */}
      <section className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="grid md:grid-cols-2 gap-20 items-center">
            <div className="order-2 md:order-1">
              <div className="grid grid-cols-1 gap-4">
                {[
                  { step: "01", title: "Diagnose", desc: "I start with the symptoms but dig for the root cause using raw data." },
                  { step: "02", title: "Strategize", desc: "I build a framework that aligns data insights with human behavior." },
                  { step: "03", title: "Execute", desc: "I implement the strategy with precision, tracking every variable." },
                  { step: "04", title: "Optimize", desc: "Continuous feedback loops to ensure the growth is sustainable." }
                ].map((item, i) => (
                  <motion.div
                    key={i}
                    initial={{ opacity: 0, x: -20 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.1 }}
                    className={`flex gap-6 p-6 border-l-2 transition-colors group ${isDarkMode ? 'border-white/10 hover:border-white' : 'border-navy/10 hover:border-navy'}`}
                  >
                    <span className={`text-2xl font-bold transition-colors ${isDarkMode ? 'text-white/20 group-hover:text-white' : 'text-navy/20 group-hover:text-navy'}`}>{item.step}</span>
                    <div>
                      <h4 className={`font-bold mb-1 ${isDarkMode ? 'text-white' : 'text-navy'}`}>{item.title}</h4>
                      <p className={`text-sm opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>{item.desc}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
            <div className="order-1 md:order-2">
              <h2 className={`text-4xl md:text-5xl font-bold tracking-tight mb-8 ${isDarkMode ? 'text-white' : 'text-navy'}`}>How I Think.</h2>
              <div className="max-w-xl">
                <p className={`text-xl leading-relaxed mb-8 opacity-70 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                  I don't believe in "best guesses." I believe in structured frameworks that remove the ego from decision-making.
                </p>
                <div className={`p-8 ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  <p className="italic font-light text-lg">
                    "Data tells you what is happening. Strategy tells you why it matters. Execution tells you what to do next."
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Social Proof Section */}
      <section className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-white/5 text-white' : 'bg-navy text-white'}`}>
        <div className="max-w-7xl mx-auto">
          <div className="grid lg:grid-cols-2 gap-20 items-center">
            <div>
              <h2 className="text-4xl md:text-6xl font-bold tracking-tighter mb-12 font-serif italic">The Proof is in <br />the Process.</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
                <div>
                  <div className="text-5xl font-black tracking-tighter mb-4">100%</div>
                  <p className="opacity-60 uppercase tracking-widest text-xs font-bold">Data Transparency</p>
                </div>
                <div>
                  <div className="text-5xl font-black tracking-tighter mb-4">4+</div>
                  <p className="opacity-60 uppercase tracking-widest text-xs font-bold">Core Disciplines Mastered</p>
                </div>
                <div>
                  <div className="text-5xl font-black tracking-tighter mb-4">0</div>
                  <p className="opacity-60 uppercase tracking-widest text-xs font-bold">Generic Solutions Provided</p>
                </div>
                <div>
                  <div className="text-5xl font-black tracking-tighter mb-4">15%</div>
                  <p className="opacity-60 uppercase tracking-widest text-xs font-bold">Avg. Margin Restoration</p>
                </div>
              </div>
            </div>
            
            <div className={`p-12 border relative ${isDarkMode ? 'border-white/20 bg-white/10' : 'border-white/10 bg-white/5'}`}>
              <Quote className="absolute -top-6 -left-6 w-12 h-12 opacity-20" />
              <p className="text-2xl font-serif italic leading-relaxed mb-8">
                "Miracle's ability to bridge the gap between complex data and human-centered strategy is what sets her apart. She doesn't just deliver reports; she delivers clarity."
              </p>
              <div className="flex items-center gap-4">
                <div className={`w-12 h-12 rounded-full flex items-center justify-center font-bold ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
                  DV
                </div>
                <div>
                  <p className="font-bold">Dr. Victory</p>
                  <p className="text-xs uppercase tracking-widest opacity-40">Strategic Partner</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Diagnostic Tool Section */}
      <section className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className="max-w-4xl mx-auto text-center">
          <div className={`inline-block p-2 text-[10px] font-bold uppercase tracking-[0.3em] mb-6 ${isDarkMode ? 'bg-white text-navy' : 'bg-navy text-white'}`}>
            Interactive Strategy Audit
          </div>
          <h2 className={`text-4xl md:text-5xl font-bold tracking-tight mb-8 ${isDarkMode ? 'text-white' : 'text-navy'}`}>What's your biggest bottleneck?</h2>
          <p className={`text-lg opacity-60 mb-16 max-w-2xl mx-auto ${isDarkMode ? 'text-white' : 'text-navy'}`}>
            I've built a quick diagnostic tool to help you identify the primary growth lever for your business right now.
          </p>
          <DiagnosticTool isDarkMode={isDarkMode} />
        </div>
      </section>

      {/* Newsletter / Lead Magnet */}
      <section className={`py-32 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className={`max-w-5xl mx-auto p-12 md:p-20 border relative overflow-hidden ${isDarkMode ? 'border-white/10 bg-white/5' : 'border-navy/10 bg-navy/5'}`}>
          <div className="relative z-10 flex flex-col md:flex-row items-center gap-12">
            <div className="flex-1 text-center md:text-left">
              <div className="flex items-center justify-center md:justify-start gap-2 mb-4 text-xs font-bold uppercase tracking-[0.3em] opacity-60">
                <Sparkles className="w-4 h-4" />
                Growth Insights
              </div>
              <h2 className={`text-3xl md:text-4xl font-bold tracking-tight mb-6 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                Get my "Growth Audit" Checklist.
              </h2>
              <p className={`text-lg opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
                The exact framework I use to identify bottlenecks in 7-figure businesses. Delivered to your inbox.
              </p>
            </div>
            
            <div className="flex-1 w-full max-w-md">
              {!isSubscribed ? (
                <form 
                  onSubmit={(e) => { e.preventDefault(); setIsSubscribed(true); }}
                  className="flex flex-col sm:flex-row gap-4"
                >
                  <input 
                    type="email" 
                    required
                    placeholder="your@email.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={`flex-grow px-6 py-4 text-sm font-medium border focus:outline-none transition-all ${isDarkMode ? 'bg-white/10 border-white/20 text-white focus:border-white' : 'bg-white border-navy/20 text-navy focus:border-navy'}`}
                  />
                  <button 
                    type="submit"
                    className={`px-8 py-4 text-xs font-bold uppercase tracking-widest transition-all flex items-center justify-center gap-2 ${isDarkMode ? 'bg-white text-navy hover:bg-white/90' : 'bg-navy text-white hover:bg-navy-light'}`}
                  >
                    Send It <Send className="w-3 h-3" />
                  </button>
                </form>
              ) : (
                <motion.div 
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className={`p-6 text-center border ${isDarkMode ? 'border-green-500/50 bg-green-500/10 text-green-500' : 'border-green-600/50 bg-green-50/50 text-green-600'}`}
                >
                  <div className="font-bold text-lg mb-1">Check your inbox!</div>
                  <div className="text-xs uppercase tracking-widest font-bold opacity-80">The checklist is on its way.</div>
                </motion.div>
              )}
            </div>
          </div>
          
          {/* Decorative Background Element */}
          <div className={`absolute top-0 right-0 w-64 h-64 translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-10 ${isDarkMode ? 'bg-white' : 'bg-navy'}`} />
        </div>
      </section>

      {/* Contact Section */}
      <section id="contact" className={`py-40 px-6 transition-colors duration-500 ${isDarkMode ? 'bg-navy' : 'bg-white'}`}>
        <div className="max-w-7xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
          >
            <h2 className={`text-5xl md:text-7xl font-bold tracking-tighter mb-8 ${isDarkMode ? 'text-white' : 'text-navy'}`}>Ready to Architect <br />Your Growth?</h2>
            <p className={`text-xl mb-12 max-w-2xl mx-auto opacity-60 ${isDarkMode ? 'text-white' : 'text-navy'}`}>
              I only work with a limited number of clients to ensure maximum impact. Let's see if we're a fit.
            </p>
            <div className="flex flex-col items-center gap-8">
              <div className="flex flex-col items-center gap-4">
                <a 
                  href="mailto:miranagorom@gmail.com" 
                  className={`text-xl md:text-3xl font-bold transition-colors flex items-center gap-4 group ${isDarkMode ? 'text-white hover:text-white/60' : 'text-navy hover:text-navy/60'}`}
                >
                  miranagorom@gmail.com 
                  <Mail className="w-6 h-6 group-hover:scale-110 transition-transform" />
                </a>
                <button 
                  onClick={copyEmail}
                  className={`text-xs font-bold uppercase tracking-widest px-4 py-2 border transition-all flex items-center gap-2 ${isDarkMode ? 'border-white/20 text-white/40 hover:text-white hover:border-white' : 'border-navy/20 text-navy/40 hover:text-navy hover:border-navy'}`}
                >
                  {copied ? 'Copied to Clipboard!' : 'Click to Copy Email'}
                </button>
              </div>
              <div className="flex gap-8 text-sm font-bold uppercase tracking-widest opacity-60">
                <a href="https://www.linkedin.com/in/miracle-maduabuchi/" target="_blank" rel="noopener noreferrer" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>LinkedIn</a>
                <a href="https://x.com/MiracleNagoTL" target="_blank" rel="noopener noreferrer" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>X (Twitter)</a>
                <a href="https://github.com/miraclenagorom" target="_blank" rel="noopener noreferrer" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>GitHub</a>
              </div>
              <a 
                href="https://calendly.com/miranagorom/business-clarity-call" 
                target="_blank" 
                rel="noopener noreferrer"
                className={`px-12 py-6 text-xl font-bold transition-all shadow-2xl ${isDarkMode ? 'bg-white text-navy hover:bg-white/90 shadow-white/5' : 'bg-navy text-white hover:bg-navy-light shadow-navy/20'}`}
              >
                Book Your Strategy Call
              </a>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className={`py-12 px-6 border-t transition-colors duration-500 ${isDarkMode ? 'bg-navy border-white/10 text-white' : 'bg-white border-navy/10 text-navy'}`}>
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="text-sm font-medium uppercase tracking-widest opacity-40">
            © 2026 Miracle Maduabuchi. All Rights Reserved.
          </div>
          <div className="flex gap-8 text-sm font-medium uppercase tracking-widest opacity-40">
            <a href="mailto:miranagorom@gmail.com" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>Email</a>
            <a href="https://github.com/miraclenagorom" target="_blank" rel="noopener noreferrer" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>GitHub</a>
            <a href="https://www.linkedin.com/in/miracle-maduabuchi/" target="_blank" rel="noopener noreferrer" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>LinkedIn</a>
            <a href="https://x.com/MiracleNagoTL" target="_blank" rel="noopener noreferrer" className={`transition-colors ${isDarkMode ? 'hover:text-white' : 'hover:text-navy'}`}>Twitter</a>
          </div>
        </div>
      </footer>

      {/* Video Modal */}
      <AnimatePresence>
        {activeVideo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-navy/95 backdrop-blur-sm"
            onClick={closeVideo}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative w-full max-w-lg aspect-[9/16] bg-black shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={closeVideo}
                className="absolute top-4 right-4 z-10 p-2 bg-white/10 hover:bg-white/20 text-white transition-colors rounded-full"
              >
                <X className="w-6 h-6" />
              </button>
              
              <div className="w-full h-full">
                <iframe
                  src={`${activeVideo.split('?')[0]}embed`}
                  className="w-full h-full border-0"
                  allowFullScreen
                  scrolling="no"
                  frameBorder="0"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
