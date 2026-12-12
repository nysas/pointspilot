/**
 * Home (FR-01): the balance up front and readable, what expires next, featured rewards and a way into the
 * concierge. The pond is decoration with a job: each koi is a real catalogue reward you can catch.
 *
 * Each section lives in `./home/<section>/`; this file only orders them and keeps every scroll trigger
 * measured against the real page as sections appear and grow.
 */
import { useEffect, useRef } from 'react';
import { useDocumentTitle } from '../lib/hooks';
import { connectScrollTrigger, refreshOnLayout } from '../lib/scrollAnim';
// Shared styles load before any section's own module, so section rules win ties with them.
import sh from './home/shared.module.css';
import { Anatomy } from './home/anatomy/Anatomy';
import { Featured } from './home/featured/Featured';
import { Hero } from './home/hero/Hero';
import { Lapse } from './home/lapse/Lapse';
import { Playback } from './home/playback/Playback';
import { Reach } from './home/reach/Reach';

export default function Home() {
  useDocumentTitle('Home');
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    connectScrollTrigger();
    // Sections appear and grow as data lands; keep every scroll trigger measured against the real page.
    return root.current ? refreshOnLayout(root.current) : undefined;
  }, []);
  return (
    <div ref={root} className={sh.home}>
      <Hero />
      <Lapse />
      <Featured />
      <Anatomy />
      <Reach />
      <Playback />
    </div>
  );
}
