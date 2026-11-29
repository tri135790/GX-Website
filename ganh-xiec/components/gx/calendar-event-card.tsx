import { type Lesson,workColors,workNames } from '@/lib/gx/types';
import { calendarColors,calendarCardText,type CalendarNames } from '@/lib/gx/calendar-display';
export function CalendarEventCard({lesson:l,names}:{lesson:Lesson;title:string;names:CalendarNames}) {
 const colors=calendarColors(workColors[l.work_kind||'legacy']);
 const card=calendarCardText(l,names,workNames[l.work_kind||'legacy']);
 return <div className="calendar-event" title={[card.heading,card.time].filter(Boolean).join(' · ')} style={{backgroundColor:colors.background,color:colors.text,borderColor:colors.border}}><div className="calendar-event-heading"><span className="calendar-event-summary">{card.heading}</span></div>{card.time&&<small className="calendar-event-time">{card.time}</small>}</div>;
}
