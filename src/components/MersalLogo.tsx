import React, { useState } from 'react';

export const OFFICIAL_MERSAL_LOGO_URL =
  'https://i.postimg.cc/668fk6LX/936677768-1173757861922996-7949638812065472933-n.jpg';

export const MersalLogo: React.FC<{
  className?: string;
  alt?: string;
}> = ({ className = 'w-10 h-10 rounded-xl border border-[#D4AF37]', alt = 'مِرسال' }) => {
  const [failed, setFailed] = useState(false);

  return (
    <img
      src={failed ? '/icon.svg' : OFFICIAL_MERSAL_LOGO_URL}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`bg-[#0B192C] object-cover ${className}`}
    />
  );
};
