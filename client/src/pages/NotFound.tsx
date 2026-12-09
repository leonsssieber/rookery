import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div className="page narrow">
      <h1>This square is empty</h1>
      <p>The page you were looking for isn't here. Maybe it was captured.</p>
      <p><Link to="/">Back to the start position</Link></p>
    </div>
  );
}
