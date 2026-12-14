import React from 'react';
import {
  LayoutDashboard,
  Sparkles,
  LineChart,
  Droplets,
  HeartPulse,
} from 'lucide-react';

interface MobileTabBarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  setActiveTab,
}) => {
  const tabs = [
    { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
    { id: 'charts', label: 'Growth', icon: LineChart },
    { id: 'routine', label: 'Routine', icon: Droplets },
    { id: 'breastfeeding', label: 'Nursing', icon: HeartPulse },
    { id: 'stages-milestones', label: 'Stages', icon: Sparkles },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md border-t border-stone-200 dark:border-stone-800 pb-safe transition-colors">
      <div className="flex items-center justify-around h-16 px-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center flex-1 h-full min-h-[2.75rem] transition-colors ${
                isActive
                  ? 'text-stone-900 dark:text-white font-semibold'
                  : 'text-stone-600 dark:text-stone-400 hover:text-stone-700 dark:hover:text-stone-200'
              }`}
            >
              <Icon className={`w-5 h-5 ${isActive ? 'text-stone-900 dark:text-white' : 'text-stone-600 dark:text-stone-400'}`} />
              <span className="text-[0.625rem] mt-1 tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
