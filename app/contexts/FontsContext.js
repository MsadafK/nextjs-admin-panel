'use client';
import { createContext, useContext, useState, useEffect } from 'react';

const FontsContext = createContext();

export const fonts = {
  inter: { name: 'Inter', value: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
  roboto: { name: 'Roboto', value: 'Roboto, "Arial", sans-serif' },
  poppins: { name: 'Poppins', value: 'Poppins, "Trebuchet MS", sans-serif' },
  montserrat: { name: 'Montserrat', value: 'Montserrat, "Arial", sans-serif' },
  lato: { name: 'Lato', value: 'Lato, "Segoe UI", sans-serif' },
  opensans: { name: 'Open Sans', value: '"Open Sans", "Segoe UI", sans-serif' },
  raleway: { name: 'Raleway', value: 'Raleway, "Segoe UI", sans-serif' },
  nunito: { name: 'Nunito', value: 'Nunito, "Trebuchet MS", sans-serif' },
  playfair: { name: 'Playfair Display', value: '"Playfair Display", Georgia, serif' },
  merriweather: { name: 'Merriweather', value: 'Merriweather, Georgia, serif' },
};

export function FontsProvider({ children }) {
  const [currentFont, setCurrentFont] = useState('inter');

  useEffect(() => {
    // Apply saved font
    const savedFont = localStorage.getItem('selectedFont') || 'inter';
    setCurrentFont(savedFont);
    applyFont(savedFont);
  }, []);

  const applyFont = (fontKey) => {
    const fontValue = fonts[fontKey]?.value || fonts.inter.value;
    document.documentElement.style.fontFamily = fontValue;
  };

  const changeFont = (fontKey) => {
    setCurrentFont(fontKey);
    localStorage.setItem('selectedFont', fontKey);
    applyFont(fontKey);
  };

  return (
    <FontsContext.Provider value={{ currentFont, changeFont, fonts }}>
      {children}
    </FontsContext.Provider>
  );
}

export function useFonts() {
  const context = useContext(FontsContext);
  if (!context) {
    throw new Error('useFonts must be used within FontsProvider');
  }
  return context;
}
