import React from 'react';

interface ClickableTextProps {
  text: string;
  onWordClick: (word: string, context: string) => void;
  className?: string;
}

export const ClickableText: React.FC<ClickableTextProps> = ({ text, onWordClick, className = "" }) => {
  const words = text.split(/(\s+)/); // Split by whitespace but keep delimiters

  const handleClick = (word: string) => {
    // Basic cleanup of punctuation
    const cleanWord = word.replace(/[.,!?;:"()]/g, '');
    if (cleanWord.length > 1) {
      onWordClick(cleanWord, text); // Pass the whole text as context
    }
  };

  return (
    <div className={`leading-relaxed ${className}`}>
      {words.map((segment, index) => {
        // If it's just whitespace, render as is
        if (/^\s+$/.test(segment)) return <span key={index}>{segment}</span>;
        
        return (
          <span
            key={index}
            onClick={() => handleClick(segment)}
            className="cursor-pointer hover:bg-blue-100 hover:text-blue-700 rounded px-0.5 transition-colors duration-150"
          >
            {segment}
          </span>
        );
      })}
    </div>
  );
};