import React from 'react';

export const AudioVisualizer: React.FC<{ isRecording: boolean }> = ({ isRecording }) => {
  if (!isRecording) return null;
  
  return (
    <div className="flex items-center justify-center gap-1 h-8 mt-2">
      {[...Array(5)].map((_, i) => (
        <div
          key={i}
          className="w-1 bg-red-500 rounded-full animate-pulse"
          style={{
            height: `${Math.random() * 20 + 10}px`,
            animationDuration: `${0.5 + Math.random() * 0.5}s`
          }}
        />
      ))}
    </div>
  );
};