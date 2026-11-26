import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';

interface IntroProps {
  onComplete: () => void;
  key?: string;
}

export default function Intro({ onComplete }: IntroProps) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onComplete();
    }, 3500);
    return () => clearTimeout(timer);
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 1, ease: "easeInOut" }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-navy text-white"
    >
      <div className="overflow-hidden">
        <motion.h1
          className="text-4xl md:text-6xl font-black tracking-tighter mb-4 flex flex-wrap justify-center"
        >
          {"Hi I'm Miracle Maduabuchi".split(" ").map((word, index) => (
            <motion.span
              key={index}
              initial={{ y: 100, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ 
                duration: 0.8, 
                delay: index * 0.1,
                ease: [0.22, 1, 0.36, 1] 
              }}
              className="mr-4"
            >
              {word}
            </motion.span>
          ))}
        </motion.h1>
      </div>
      
      {/* Subtitle removed as requested */}

      <motion.div
        initial={{ scaleX: 0 }}
        animate={{ scaleX: 1 }}
        transition={{ delay: 1.5, duration: 1.5, ease: "easeInOut" }}
        className="absolute bottom-0 left-0 h-1 bg-white origin-left w-full"
      />
    </motion.div>
  );
}
