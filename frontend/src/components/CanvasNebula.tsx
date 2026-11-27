import React, { useEffect, useRef } from 'react';

export const CanvasNebula: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let particles: Particle[] = [];
    // 品牌色：鎏金和橙红点缀
    const colors = ['#D4AF37', '#FF4E00', '#D4AF37', '#888888'];

    class Particle {
      x: number;
      y: number;
      radius: number;
      vx: number;
      vy: number;
      color: string;
      alpha: number;
      baseAlpha: number;
      seed: number;

      constructor(width: number, height: number) {
        this.x = Math.random() * width;
        this.y = Math.random() * height;
        // 调整大小：稍微大一点以便在手机和深色背景上更显眼
        this.radius = Math.random() * 2.0 + 1.0;
        // 缓慢游走
        this.vx = (Math.random() - 0.5) * 0.25;
        this.vy = (Math.random() - 0.5) * 0.25;
        this.color = colors[Math.floor(Math.random() * colors.length)];
        this.baseAlpha = Math.random() * 0.5 + 0.3; // 提升基础透明度
        this.alpha = this.baseAlpha;
        this.seed = Math.random() * Math.PI * 2;
      }

      update(width: number, height: number) {
        this.x += this.vx;
        this.y += this.vy;

        // 边界循环
        if (this.x < 0) this.x = width;
        if (this.x > width) this.x = 0;
        if (this.y < 0) this.y = height;
        if (this.y > height) this.y = 0;
        
        // 呼吸闪烁效果
        this.alpha = this.baseAlpha + Math.sin(Date.now() * 0.001 + this.seed) * 0.2;
        if(this.alpha < 0.1) this.alpha = 0.1;
      }

      draw(ctx: CanvasRenderingContext2D) {
        ctx.save();
        ctx.globalAlpha = this.alpha;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        // 添加发光
        ctx.shadowBlur = 10;
        ctx.shadowColor = this.color;
        ctx.fill();
        ctx.restore();
      }
    }

    const init = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      particles = [];
      // 增加粒子密度
      const particleCount = Math.floor((canvas.width * canvas.height) / 8000); 
      for (let i = 0; i < particleCount; i++) {
        particles.push(new Particle(canvas.width, canvas.height));
      }
    };

    const animate = () => {
      // 拖尾清屏效果：深色背景带有一点点透明度，让粒子有轨迹
      ctx.fillStyle = 'rgba(13, 14, 16, 0.4)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      // 绘制粒子之间的战略网络连线
      for (let i = 0; i < particles.length; i++) {
        for (let j = i + 1; j < particles.length; j++) {
          const dx = particles[i].x - particles[j].x;
          const dy = particles[i].y - particles[j].y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          
          if (dist < 150) { // 增加连线判定距离
            ctx.beginPath();
            ctx.strokeStyle = particles[i].color;
            // 提升连线的亮度
            ctx.globalAlpha = ((150 - dist) / 150) * 0.35; 
            ctx.lineWidth = 0.8;
            ctx.moveTo(particles[i].x, particles[i].y);
            ctx.lineTo(particles[j].x, particles[j].y);
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
      }

      particles.forEach(p => {
        p.update(canvas.width, canvas.height);
        p.draw(ctx);
      });

      animationFrameId = requestAnimationFrame(animate);
    };

    init();
    animate();

    window.addEventListener('resize', init);

    return () => {
      window.removeEventListener('resize', init);
      cancelAnimationFrame(animationFrameId);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full z-0 pointer-events-none"
    />
  );
};
