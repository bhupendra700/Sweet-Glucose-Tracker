import { useEffect, useRef } from 'react';
import { Chart, LineController, LineElement, LinearScale, PointElement, Tooltip } from 'chart.js';
import { displayDate } from './readingFormat.js';

Chart.register(LineController, LineElement, LinearScale, PointElement, Tooltip);

export function MonthlyChart({ readings, start, end }) {
  const canvas = useRef(null);

  useEffect(() => {
    const startDay = Number(start.slice(-2));
    const endDay = Number(end.slice(-2));
    const singleDay = startDay === endDay;
    const chart = new Chart(canvas.current, {
      type: 'line',
      data: {
        datasets: [{
          data: readings.map(({ date, average }) => ({ x: Number(date.slice(-2)), y: average, date })),
          label: 'Daily average',
          borderColor: '#23664f',
          backgroundColor: '#23664f',
          borderWidth: 2,
          pointRadius: 4,
          pointHitRadius: 8,
          clip: 8,
        }],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: {
            type: 'linear',
            min: singleDay ? startDay - 0.5 : startDay,
            max: singleDay ? endDay + 0.5 : endDay,
            ticks: { precision: 0, maxTicksLimit: 8 },
            title: { display: true, text: 'Day of month' },
          },
          y: {
            title: { display: true, text: 'mg/dL' },
            grace: '10%',
          },
        },
        plugins: {
          tooltip: {
            callbacks: {
              title: ([point]) => displayDate(point.raw.date),
              label: (point) => `${point.parsed.y.toFixed(1)} mg/dL`,
            },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [readings, start, end]);

  return (
    <figure className="monthly-chart">
      <figcaption>
        <h3>Daily average trend</h3>
        <p className="subtle">Points mark days with recorded readings.</p>
      </figcaption>
      <div className="chart-canvas">
        <canvas ref={canvas} role="img" aria-label="Line chart of daily glucose averages" />
      </div>
      <details>
        <summary>View chart data</summary>
        <table>
          <thead><tr><th scope="col">Date</th><th scope="col">Average (mg/dL)</th><th scope="col">Readings</th></tr></thead>
          <tbody>
            {readings.map(({ date, average, count }) => (
              <tr key={date}><th scope="row">{displayDate(date)}</th><td>{average.toFixed(1)}</td><td>{count}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
