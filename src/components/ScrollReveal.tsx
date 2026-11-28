import React, { useEffect, useRef, useState } from 'react';
// Reusable ScrollReveal component using Intersection Observer API
interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  animation?: 'fade-in-up' | 'scale-in' | 'fade';
  delayMs?: number;
  durationMs?: number;
  threshold?: number;
}

export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
  animation = 'fade-in-up',
  delayMs = 0,
  threshold = 0.1,
}) => {
  const [isVisible, setIsVisible] = useState(false);
  const domRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsVisible(true);
            if (domRef.current) {
              observer.unobserve(domRef.current);
            }
          }
        });
      },
      { threshold }
    );

    const currentEl = domRef.current;
    if (currentEl) {
      observer.observe(currentEl);
    }

    return () => {
      if (currentEl) {
        observer.unobserve(currentEl);
      }
    };
  }, [threshold]);

  const getAnimationClass = () => {
    if (!isVisible) return 'opacity-0 translate-y-6';
    switch (animation) {
      case 'scale-in':
        return 'opacity-100 scale-100 translate-y-0 transition-all duration-600 cubic-bezier(0.16, 1, 0.3, 1)';
      case 'fade':
        return 'opacity-100 transition-opacity duration-600';
      case 'fade-in-up':
      default:
        return 'opacity-100 translate-y-0 transition-all duration-600 cubic-bezier(0.16, 1, 0.3, 1)';
    }
  };

  return (
    <div
      ref={domRef}
      style={{ transitionDelay: `${delayMs}ms` }}
      className={`transform will-change-[transform,opacity] ${getAnimationClass()} ${className}`}
    >
      {children}
    </div>
  );
};

export default ScrollReveal;
